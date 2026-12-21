import type { z } from 'zod';

export interface ChatMessage {
  readonly role: 'user' | 'assistant';
  readonly content: string;
}

/**
 * One structured-output call. Output schemas must be plain data shapes
 * (no refinements or transforms): they are sent to the provider as JSON
 * Schema. Domain validation happens after the call, in deterministic code.
 */
export interface StructuredRequest<S extends z.ZodType> {
  /** Stable task name ("translate", "intake"), used in logs and cassette paths. */
  readonly task: string;
  /** Must be stable across calls (no timestamps or ids): it is prompt-cached. */
  readonly system: string;
  readonly messages: readonly ChatMessage[];
  readonly schema: S;
}

export interface CallMeta {
  readonly model: string;
  readonly latencyMs: number;
  readonly source: 'live' | 'cassette' | 'scripted';
  readonly inputTokens?: number | undefined;
  readonly outputTokens?: number | undefined;
  readonly cacheReadTokens?: number | undefined;
  readonly cacheWriteTokens?: number | undefined;
}

export interface StructuredResult<T> {
  readonly output: T;
  readonly meta: CallMeta;
}

/** The only LLM surface the rest of the system depends on. */
export interface StructuredLlm {
  generate<S extends z.ZodType>(
    request: StructuredRequest<S>,
  ): Promise<StructuredResult<z.output<S>>>;
}

export type LlmErrorKind =
  'refusal' | 'truncated' | 'invalid_output' | 'cassette_missing' | 'provider_error';

export class LlmError extends Error {
  override readonly name = 'LlmError';

  constructor(
    readonly kind: LlmErrorKind,
    message: string,
    readonly details?: Readonly<Record<string, unknown>>,
  ) {
    super(message);
  }
}
