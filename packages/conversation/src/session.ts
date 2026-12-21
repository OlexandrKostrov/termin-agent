import {
  DomainError,
  SUPPORTED_LOCALES,
  type Constraints,
  type Locale,
  type Visit,
} from '@termin/domain';
import { CATALOG, messages, renderConfirmation } from '@termin/i18n';
import { runIntake, type IntakeTurn, type MissingField, type Resolution } from '@termin/intake';
import type { StructuredLlm } from '@termin/llm';
import { TranslationRejected, translate, type Translation } from '@termin/translate';
import { sessionMachine, type SessionPhase } from './session-machine.js';

/**
 * Where a piece of text came from. Reviewers and evals use this to check
 * that facts never pass through machine translation.
 */
export type TextSource = 'user' | 'catalog' | 'translated' | 'agent';

export interface TranscriptEntry {
  readonly role: 'user' | 'agent';
  /** In the user's language. */
  readonly text: string;
  /** German pivot text; null if translation was rejected. */
  readonly de: string | null;
  readonly source: TextSource;
}

export interface StepTimings {
  readonly translateInMs?: number;
  readonly intakeMs?: number;
  readonly translateOutMs?: number;
}

export type AgentReply =
  | {
      readonly kind: 'greeting' | 'question' | 'retry';
      readonly text: string;
      readonly timings: StepTimings;
    }
  | {
      readonly kind: 'confirmation';
      readonly lines: readonly string[];
      readonly text: string;
      readonly timings: StepTimings;
    };

/** What a confirmed session hands to the booking side (request `draft` → `queued`). */
export interface ConfirmedIntake {
  readonly userLocale: Locale;
  readonly originalText: string;
  readonly constraints: Constraints;
  readonly visit: Visit;
  readonly unsupported: readonly string[];
}

export interface SessionOptions {
  readonly llm: StructuredLlm;
  /** Injected clock, ISO instant with offset. */
  readonly now: () => string;
  /** Literals never sent through translation, e.g. the patient's name. */
  readonly protectTerms?: readonly string[];
}

interface Pending {
  readonly constraints: Constraints;
  readonly visit: Visit;
  readonly unsupported: readonly string[];
}

const FIELD_ORDER: readonly MissingField[] = ['when', 'visitKind', 'newPatient', 'shareDetail'];

/** The fallback question for the most important open point, from the catalog. */
export function fallbackField(resolution: Exclude<Resolution, { complete: true }>): MissingField {
  const open = new Set([...resolution.missing, ...resolution.problems.map((p) => p.field)]);
  return FIELD_ORDER.find((f) => open.has(f)) ?? 'when';
}

/**
 * One user's session. Each user turn goes through the German pivot:
 * user language → German → intake agent (German) → user language.
 * Facts shown back (dates, times, the plan) are rendered from data via the
 * catalog, never machine-translated.
 */
export class Session {
  private phaseValue: SessionPhase = sessionMachine.initial;
  private localeValue: Locale | undefined;
  private readonly entries: TranscriptEntry[] = [];
  private pending: Pending | undefined;

  constructor(private readonly options: SessionOptions) {}

  get phase(): SessionPhase {
    return this.phaseValue;
  }

  get locale(): Locale | undefined {
    return this.localeValue;
  }

  get transcript(): readonly TranscriptEntry[] {
    return this.entries;
  }

  /** The picker: every language named in itself, with the prompt in each language. */
  static languageOptions(): { locale: Locale; name: string; prompt: string }[] {
    return SUPPORTED_LOCALES.map((locale) => ({
      locale,
      name: CATALOG[locale].languageName,
      prompt: CATALOG[locale].chooseLanguage,
    }));
  }

  selectLanguage(locale: Locale): AgentReply {
    this.move('intake');
    this.localeValue = locale;
    const text = messages(locale).greeting;
    this.entries.push({ role: 'agent', text, de: CATALOG.de.greeting, source: 'catalog' });
    return { kind: 'greeting', text, timings: {} };
  }

  async send(userText: string): Promise<AgentReply> {
    const locale = this.requireLocale();
    if (this.phaseValue === 'confirming') {
      // Free text while confirming is a correction, never a "yes".
      this.move('intake');
      this.pending = undefined;
    }
    if (this.phaseValue !== 'intake') this.illegal('send');

    const terms = this.options.protectTerms ?? [];
    let inbound: Translation;
    try {
      inbound = await translate(this.options.llm, {
        text: userText,
        from: locale,
        to: 'de',
        protectTerms: terms,
      });
    } catch (error) {
      if (!(error instanceof TranslationRejected)) throw error;
      this.entries.push({ role: 'user', text: userText, de: null, source: 'user' });
      const text = messages(locale).translationFailed;
      this.entries.push({
        role: 'agent',
        text,
        de: CATALOG.de.translationFailed,
        source: 'catalog',
      });
      return { kind: 'retry', text, timings: {} };
    }
    this.entries.push({ role: 'user', text: userText, de: inbound.text, source: 'user' });

    const intake = await runIntake(this.options.llm, {
      turns: this.germanTurns(),
      now: this.options.now(),
    });
    const timings = { translateInMs: inbound.latencyMs, intakeMs: intake.latencyMs };
    const r = intake.resolution;

    if (r.complete) {
      const back = (de: string): Promise<string | undefined> =>
        translate(this.options.llm, { text: de, from: 'de', to: locale, protectTerms: terms }).then(
          (t) => t.text,
          (error: unknown) => {
            if (error instanceof TranslationRejected) return undefined;
            throw error;
          },
        );
      const started = performance.now();
      const detailMeaning =
        r.visit.detailDe === undefined ? undefined : await back(r.visit.detailDe);
      const unsupported = await Promise.all(
        intake.unsupported.map(async (u) => (await back(u.text)) ?? u.text),
      );
      const translateOutMs = Math.round(performance.now() - started);

      const visit: Visit = {
        kind: r.visit.kind,
        newPatient: r.visit.newPatient,
        shareDetail: r.visit.shareDetail,
        ...(r.visit.detailDe !== undefined && {
          detailDe: r.visit.detailDe,
          detail: detailMeaning ?? r.visit.detailDe,
        }),
      };
      this.pending = { constraints: r.constraints, visit, unsupported };
      const lines = renderConfirmation(
        { constraints: r.constraints, visit, detailMeaning, unsupported },
        locale,
      );
      const deLines = renderConfirmation(
        { constraints: r.constraints, visit, unsupported: intake.unsupported.map((u) => u.text) },
        'de',
      );
      const text = lines.join('\n');
      this.entries.push({ role: 'agent', text, de: deLines.join('\n'), source: 'catalog' });
      this.move('confirming');
      return { kind: 'confirmation', lines, text, timings: { ...timings, translateOutMs } };
    }

    // Ask: the agent's own German question, translated; or a fixed catalog question.
    if (intake.draft.questionDe !== null) {
      try {
        const out = await translate(this.options.llm, {
          text: intake.draft.questionDe,
          from: 'de',
          to: locale,
          protectTerms: terms,
        });
        this.entries.push({
          role: 'agent',
          text: out.text,
          de: out.source,
          source: locale === 'de' ? 'agent' : 'translated',
        });
        return {
          kind: 'question',
          text: out.text,
          timings: { ...timings, translateOutMs: out.latencyMs },
        };
      } catch (error) {
        if (!(error instanceof TranslationRejected)) throw error;
      }
    }
    const field = fallbackField(r);
    const text = messages(locale).ask[field];
    this.entries.push({ role: 'agent', text, de: CATALOG.de.ask[field], source: 'catalog' });
    return { kind: 'question', text, timings };
  }

  /** Explicit confirmation (a button, not free text). */
  confirm(): ConfirmedIntake {
    const locale = this.requireLocale();
    const pending = this.pending;
    if (this.phaseValue !== 'confirming' || pending === undefined) this.illegal('confirm');
    this.move('submitted');
    return {
      userLocale: locale,
      originalText: this.entries
        .filter((e) => e.role === 'user')
        .map((e) => e.text)
        .join('\n'),
      ...pending,
    };
  }

  cancel(): void {
    this.move('cancelled');
  }

  /** German side of the transcript, starting at the first user turn the agent understood. */
  private germanTurns(): IntakeTurn[] {
    const turns = this.entries.flatMap((e) =>
      e.de === null ? [] : [{ role: e.role, textDe: e.de }],
    );
    const firstUser = turns.findIndex((t) => t.role === 'user');
    return turns.slice(firstUser);
  }

  private requireLocale(): Locale {
    if (this.localeValue === undefined) this.illegal('use the session before choosing a language');
    return this.localeValue;
  }

  private move(to: SessionPhase): void {
    this.phaseValue = sessionMachine.transition(this.phaseValue, to);
  }

  private illegal(action: string): never {
    throw new DomainError(
      'ILLEGAL_TRANSITION',
      `session: cannot ${action} in phase ${this.phaseValue}`,
      {
        phase: this.phaseValue,
      },
    );
  }
}
