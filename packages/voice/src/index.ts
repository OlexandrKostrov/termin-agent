import type { Locale } from '@termin/domain';

/**
 * What travels between the user and the agent. Text today; audio once a
 * speech vendor is chosen (that adds a paid service, so it needs sign-off).
 */
export type Utterance =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'audio'; readonly mimeType: string; readonly data: Uint8Array };

export interface Transcript {
  readonly text: string;
  /** 0..1 where the engine reports it. Low confidence should trigger a read-back. */
  readonly confidence?: number;
  readonly latencyMs: number;
}

export interface SpeechToText {
  transcribe(input: Utterance, locale: Locale): Promise<Transcript>;
}

export interface TextToSpeech {
  synthesize(
    text: string,
    locale: Locale,
  ): Promise<{ readonly output: Utterance; readonly latencyMs: number }>;
}

/** BCP-47 tags for speech engines; the call to the practice is always de-DE. */
export const SPEECH_TAGS: Readonly<Record<Locale, string>> = {
  de: 'de-DE',
  en: 'en-GB',
  es: 'es-ES',
  fr: 'fr-FR',
  it: 'it-IT',
  pl: 'pl-PL',
  uk: 'uk-UA',
};

/** Text in, text out: the CLI and the evals run the same pipeline without audio. */
export class TextPassthrough implements SpeechToText, TextToSpeech {
  transcribe(input: Utterance): Promise<Transcript> {
    if (input.kind !== 'text') {
      return Promise.reject(new TypeError('TextPassthrough cannot transcribe audio'));
    }
    return Promise.resolve({ text: input.text, confidence: 1, latencyMs: 0 });
  }

  synthesize(text: string): Promise<{ output: Utterance; latencyMs: number }> {
    return Promise.resolve({ output: { kind: 'text', text }, latencyMs: 0 });
  }
}
