import type { Locale } from '@termin/domain';
import type { StructuredLlm } from '@termin/llm';
import { z } from 'zod';
import { checkMarkers, protect, restore, type MarkerProblem } from './placeholders.js';

export const LANGUAGE_NAMES: Readonly<Record<Locale, string>> = {
  de: 'German',
  en: 'English',
  es: 'Spanish',
  fr: 'French',
  it: 'Italian',
  pl: 'Polish',
  uk: 'Ukrainian',
};

/**
 * Stable across calls (prompt-cached). Language pair and text travel in the
 * user message. The register table matches the fixed texts in @termin/i18n.
 */
export const TRANSLATE_SYSTEM = `You translate messages between a user and a German-speaking booking assistant for doctor's appointments.

Rules:
- Translate faithfully. Do not add, drop, soften or answer anything. Keep questions as questions.
- Markers like ⟦1⟧ stand for facts (times, dates, numbers, names). Copy every marker exactly once, unchanged, into the translation, in the position the grammar needs. Never translate, merge, split, drop or invent markers.
- Keep the user's level of certainty: "maybe", "ideally" and "only" carry meaning.
- Register: German uses "Sie"; Spanish "usted"; French "vous"; Italian "Lei"; Polish informal "ty"; Ukrainian formal "ви"; English neutral.
- Output only the translation in the target language.`;

const outputSchema = z.object({ translation: z.string() });

export interface TranslateInput {
  readonly text: string;
  readonly from: Locale;
  readonly to: Locale;
  /** Literals to keep verbatim in addition to numbers and emails (e.g. names). */
  readonly protectTerms?: readonly string[];
}

export interface Translation {
  readonly from: Locale;
  readonly to: Locale;
  readonly source: string;
  readonly text: string;
  readonly protectedSpans: number;
  readonly latencyMs: number;
}

/** The translation dropped or altered a fact. The turn is rejected; nothing is guessed. */
export class TranslationRejected extends Error {
  override readonly name = 'TranslationRejected';

  constructor(
    readonly problems: readonly MarkerProblem[],
    readonly input: TranslateInput,
  ) {
    super(`Translation ${input.from}→${input.to} lost protected facts`);
  }
}

export async function translate(llm: StructuredLlm, input: TranslateInput): Promise<Translation> {
  if (input.from === input.to) {
    return { ...input, source: input.text, text: input.text, protectedSpans: 0, latencyMs: 0 };
  }
  const masked = protect(input.text, input.protectTerms);
  const { output, meta } = await llm.generate({
    task: 'translate',
    system: TRANSLATE_SYSTEM,
    messages: [
      {
        role: 'user',
        content: JSON.stringify({
          source_language: LANGUAGE_NAMES[input.from],
          target_language: LANGUAGE_NAMES[input.to],
          text: masked.text,
        }),
      },
    ],
    schema: outputSchema,
  });
  const problems = checkMarkers(output.translation, masked.spans);
  if (problems.length > 0) throw new TranslationRejected(problems, input);
  return {
    from: input.from,
    to: input.to,
    source: input.text,
    text: restore(output.translation, masked.spans),
    protectedSpans: masked.spans.size,
    latencyMs: meta.latencyMs,
  };
}
