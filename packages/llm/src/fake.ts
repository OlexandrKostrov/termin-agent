import type { z } from 'zod';
import {
  LlmError,
  type StructuredLlm,
  type StructuredRequest,
  type StructuredResult,
} from './types.js';

/** A scripted reply: a fixed value, or a function of the request (wrapped in `{ fn }`). */
export type ScriptedReply =
  | { readonly fn: (req: StructuredRequest<z.ZodType>) => unknown }
  | Readonly<Record<string, unknown>>;

/**
 * Test double: replies come from per-task queues, in order. Every reply is
 * validated against the request schema, like a real provider's output.
 */
export class ScriptedLlm implements StructuredLlm {
  readonly calls: StructuredRequest<z.ZodType>[] = [];
  private readonly queues: Map<string, ScriptedReply[]>;

  constructor(script: Readonly<Record<string, readonly ScriptedReply[]>>) {
    this.queues = new Map(Object.entries(script).map(([task, replies]) => [task, [...replies]]));
  }

  generate<S extends z.ZodType>(req: StructuredRequest<S>): Promise<StructuredResult<z.output<S>>> {
    this.calls.push(req);
    const next = this.queues.get(req.task)?.shift();
    if (next === undefined) {
      return Promise.reject(
        new LlmError('cassette_missing', `No scripted reply left for task "${req.task}"`),
      );
    }
    const raw = typeof next.fn === 'function' ? (next.fn as (r: typeof req) => unknown)(req) : next;
    const parsed = req.schema.safeParse(raw);
    if (!parsed.success) {
      return Promise.reject(
        new LlmError('invalid_output', `Scripted reply for "${req.task}" fails the schema`),
      );
    }
    return Promise.resolve({
      output: parsed.data,
      meta: { model: 'scripted', latencyMs: 0, source: 'scripted' },
    });
  }

  /** Replies not consumed yet, by task; tests assert this is empty. */
  remaining(): Record<string, number> {
    return Object.fromEntries(
      [...this.queues].filter(([, q]) => q.length > 0).map(([t, q]) => [t, q.length]),
    );
  }
}
