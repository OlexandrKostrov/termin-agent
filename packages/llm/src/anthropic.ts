import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import type { z } from 'zod';
import {
  LlmError,
  type StructuredLlm,
  type StructuredRequest,
  type StructuredResult,
} from './types.js';

export const DEFAULT_MODEL = 'claude-opus-5-5';
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

export interface AnthropicLlmOptions {
  /** Injected for tests; defaults to `new Anthropic()` (env / `ant auth login` credentials). */
  readonly client?: Anthropic;
  readonly model?: string;
  /** Explicit, because Opus 5.5 defaults to `medium`. Tuned per task with evals. */
  readonly effort?: Effort;
  /** Per-task override, e.g. `{ translate: 'low' }`: translation needs less thinking than intake. */
  readonly taskEffort?: Readonly<Record<string, Effort>>;
  readonly maxTokens?: number;
  /**
   * Server-side fallback to another model if a safety classifier declines
   * (e.g. a false positive on medical wording). On by default.
   */
  readonly fallbacks?: boolean;
}

/** Structured outputs via the Anthropic Messages API (`messages.parse` + zod). */
export class AnthropicLlm implements StructuredLlm {
  private readonly client: Anthropic;
  private readonly model: string;
  private readonly effort: Effort;
  private readonly taskEffort: Readonly<Record<string, Effort>>;
  private readonly maxTokens: number;
  private readonly fallbacks: boolean;

  constructor(options: AnthropicLlmOptions = {}) {
    this.client = options.client ?? new Anthropic();
    this.model = options.model ?? DEFAULT_MODEL;
    this.effort = options.effort ?? 'medium';
    this.taskEffort = options.taskEffort ?? {};
    this.maxTokens = options.maxTokens ?? 16_000;
    this.fallbacks = options.fallbacks ?? true;
  }

  async generate<S extends z.ZodType>(
    req: StructuredRequest<S>,
  ): Promise<StructuredResult<z.output<S>>> {
    const started = performance.now();
    let response;
    try {
      response = await this.client.beta.messages.parse({
        model: this.model,
        max_tokens: this.maxTokens,
        ...(this.fallbacks && { betas: [FALLBACK_BETA], fallbacks: 'default' as const }),
        // Stable system prompt first, cached; per-call content goes in messages.
        system: [{ type: 'text', text: req.system, cache_control: { type: 'ephemeral' } }],
        messages: req.messages.map((m) => ({ role: m.role, content: m.content })),
        output_config: {
          effort: this.taskEffort[req.task] ?? this.effort,
          format: betaZodOutputFormat(req.schema),
        },
      });
    } catch (error) {
      if (error instanceof Anthropic.APIError) {
        throw new LlmError('provider_error', `Anthropic API error ${String(error.status)}`, {
          task: req.task,
          status: error.status,
        });
      }
      throw error;
    }
    const latencyMs = Math.round(performance.now() - started);

    if (response.stop_reason === 'refusal') {
      throw new LlmError('refusal', 'The model declined the request', {
        task: req.task,
        category: response.stop_details?.category ?? null,
      });
    }
    if (response.stop_reason === 'max_tokens') {
      throw new LlmError('truncated', 'Output hit max_tokens', { task: req.task });
    }
    // Re-validate: the API enforces the JSON shape; zod enforces everything else.
    const parsed = req.schema.safeParse(response.parsed_output);
    if (!parsed.success) {
      throw new LlmError('invalid_output', 'Output did not match the schema', {
        task: req.task,
        issues: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
      });
    }
    return {
      output: parsed.data,
      meta: {
        model: response.model,
        latencyMs,
        source: 'live',
        inputTokens: response.usage.input_tokens,
        outputTokens: response.usage.output_tokens,
        cacheReadTokens: response.usage.cache_read_input_tokens ?? undefined,
        cacheWriteTokens: response.usage.cache_creation_input_tokens ?? undefined,
      },
    };
  }
}
