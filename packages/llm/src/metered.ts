import type { z } from 'zod';
import type { CallMeta, StructuredLlm, StructuredRequest, StructuredResult } from './types.js';

/** USD per million tokens. */
export interface Pricing {
  readonly input: number;
  readonly output: number;
  readonly cacheRead: number;
  readonly cacheWrite: number;
}

/** Claude Opus 5.5 list prices (5-minute cache writes). */
export const OPUS_5_5_PRICING: Pricing = { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 };

export interface MeteredCall {
  readonly task: string;
  readonly meta: CallMeta;
}

export function costUsd(meta: CallMeta, pricing: Pricing): number {
  return (
    ((meta.inputTokens ?? 0) * pricing.input +
      (meta.outputTokens ?? 0) * pricing.output +
      (meta.cacheReadTokens ?? 0) * pricing.cacheRead +
      (meta.cacheWriteTokens ?? 0) * pricing.cacheWrite) /
    1_000_000
  );
}

/** Records every call's metadata (latency, tokens) for reports. */
export class MeteredLlm implements StructuredLlm {
  readonly calls: MeteredCall[] = [];

  constructor(private readonly inner: StructuredLlm) {}

  async generate<S extends z.ZodType>(
    req: StructuredRequest<S>,
  ): Promise<StructuredResult<z.output<S>>> {
    const result = await this.inner.generate(req);
    this.calls.push({ task: req.task, meta: result.meta });
    return result;
  }
}
