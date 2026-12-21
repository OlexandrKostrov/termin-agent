import type { ChatMessage, StructuredLlm } from '@termin/llm';
import { WEEKDAYS_DE, instantInBerlin } from '@termin/time-de';
import { draftSchema, type Draft } from './draft.js';
import { resolveDraft, type Resolution } from './resolve.js';

/** One turn of the intake conversation, always in German (the pivot language). */
export interface IntakeTurn {
  readonly role: 'user' | 'agent';
  readonly textDe: string;
}

export interface UnsupportedWish {
  readonly text: string;
  /** False if the model paraphrased instead of quoting. Kept either way: wishes are never dropped. */
  readonly verbatim: boolean;
}

export interface IntakeResult {
  readonly draft: Draft;
  readonly resolution: Resolution;
  readonly unsupported: readonly UnsupportedWish[];
  readonly latencyMs: number;
}

export const INTAKE_SYSTEM = `You are the intake step of a German-speaking assistant that phones a doctor's practice in Germany to book an appointment for the user. You read the conversation so far (in German) and fill a booking draft. You do not book anything and you do not talk to the practice.

How to fill the draft:
- Use only what the user said. Never assume a time window, a visit type or whether they are a new patient. Leave a field null when the user has not said it.
- "when": relative expressions stay relative. "diese Woche" → this_week; "nächste Woche" → next_week; "in zwei Wochen" / "übernächste Woche" → in_weeks with weeks=2. Use date_range or single_date only for calendar dates the user named, written as YYYY-MM-DD, using today's date from the context line to pick the year. Do not compute weekday dates yourself.
- Times are 24h HH:mm. "nach 15 Uhr" / "ab 15 Uhr" → earliestStart "15:00". "vormittags" → latestStart "12:00". "nachmittags" → earliestStart "12:00". If a time is ambiguous (e.g. "nach 3"), leave it null and ask.
- Excluded weekdays as ISO numbers: Montag=1 … Sonntag=7.
- visitKind: general (allgemeine Sprechstunde), checkup (Vorsorge, Check-up), acute (akute Beschwerden), follow_up (Nachkontrolle), vaccination (Impfung), prescription (Rezept).
- detailDe: the reason for the visit in plain German, close to the user's words, without adding medical detail. null if they gave no reason.
- shareDetail: true only if the user explicitly allowed telling the practice the reason; false if they declined; null if not asked yet.
- unsupported: any wish the fields cannot express (a specific doctor, "not too early in the morning on Fridays only", language of the doctor, accessibility, "the earliest possible"), as an exact quote copied from the user's words. Never drop a wish silently.
- Later messages override earlier ones.
- questionDe: if something required is missing or unclear (when, visitKind, newPatient, or shareDetail when a reason was given), ask exactly one short, polite question in German using "Sie", about the most important open point. Otherwise null.`;

function contextLine(nowIso: string): string {
  const now = instantInBerlin(nowIso);
  return `[Kontext: Heute ist ${WEEKDAYS_DE[now.weekday]}, ${now.toISODate()}, Zeitzone Europe/Berlin.]`;
}

/** Alternating user/assistant messages; the first carries the date context. */
export function toMessages(turns: readonly IntakeTurn[], nowIso: string): ChatMessage[] {
  const messages: ChatMessage[] = [];
  for (const t of turns) {
    const role = t.role === 'user' ? 'user' : 'assistant';
    const last = messages.at(-1);
    if (last?.role === role) {
      messages[messages.length - 1] = { role, content: `${last.content}\n${t.textDe}` };
    } else {
      messages.push({ role, content: t.textDe });
    }
  }
  const first = messages[0];
  if (first?.role !== 'user') throw new RangeError('Intake conversation must start with the user');
  if (messages.at(-1)?.role !== 'user')
    throw new RangeError('Intake conversation must end with the user');
  messages[0] = { role: 'user', content: `${contextLine(nowIso)}\n${first.content}` };
  return messages;
}

const normalize = (s: string): string =>
  s
    .toLocaleLowerCase('de')
    .replace(/[„“”"'‚‘’«»]/gu, '')
    .replace(/\s+/gu, ' ')
    .trim();

/** Marks each unsupported wish as verbatim if it is a substring of what the user said. */
export function checkQuotes(
  quotes: readonly string[],
  turns: readonly IntakeTurn[],
): UnsupportedWish[] {
  const said = normalize(
    turns
      .filter((t) => t.role === 'user')
      .map((t) => t.textDe)
      .join(' \n '),
  );
  const seen = new Set<string>();
  const out: UnsupportedWish[] = [];
  for (const q of quotes) {
    const text = q.trim();
    const key = normalize(text);
    if (key === '' || seen.has(key)) continue;
    seen.add(key);
    out.push({ text, verbatim: said.includes(key) });
  }
  return out;
}

export async function runIntake(
  llm: StructuredLlm,
  input: { readonly turns: readonly IntakeTurn[]; readonly now: string },
): Promise<IntakeResult> {
  const { output, meta } = await llm.generate({
    task: 'intake',
    system: INTAKE_SYSTEM,
    messages: toMessages(input.turns, input.now),
    schema: draftSchema,
  });
  return {
    draft: output,
    resolution: resolveDraft(output, input.now),
    unsupported: checkQuotes(output.unsupported, input.turns),
    latencyMs: meta.latencyMs,
  };
}
