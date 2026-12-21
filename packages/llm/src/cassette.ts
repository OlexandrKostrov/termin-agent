import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import {
  LlmError,
  type StructuredLlm,
  type StructuredRequest,
  type StructuredResult,
} from './types.js';

export type CassetteMode = 'replay' | 'record' | 'live';

export interface CassetteOptions {
  readonly dir: string;
  readonly mode: CassetteMode;
  /** Needed for `record` and `live`; never touched in `replay`. */
  readonly inner?: StructuredLlm;
}

const cassetteFileSchema = z.object({
  key: z.string(),
  task: z.string(),
  messages: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string() })),
  output: z.unknown(),
  model: z.string(),
  recordedLatencyMs: z.number(),
  /** Token usage of the recorded call, so evals can report cost from cassettes. */
  usage: z
    .object({
      inputTokens: z.number(),
      outputTokens: z.number(),
      cacheReadTokens: z.number(),
      cacheWriteTokens: z.number(),
    })
    .nullable(),
});

/** Sorts object keys so semantically equal requests hash equally. */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => [k, canonical(v)]),
    );
  }
  return value;
}

/**
 * The cassette key covers everything that can change the answer: task,
 * system prompt, messages and output schema. Editing a prompt therefore
 * invalidates its cassettes, and replay fails loudly instead of serving
 * a stale answer.
 */
export function cassetteKey(req: StructuredRequest<z.ZodType>): string {
  const material = canonical({
    task: req.task,
    system: req.system,
    messages: req.messages,
    schema: z.toJSONSchema(req.schema, { io: 'output', unrepresentable: 'any' }),
  });
  return createHash('sha256').update(JSON.stringify(material)).digest('hex');
}

/** Record/replay wrapper so tests and CI make no API calls. */
export class CassetteLlm implements StructuredLlm {
  constructor(private readonly options: CassetteOptions) {}

  private pathFor(task: string, key: string): string {
    return join(this.options.dir, task, `${key.slice(0, 16)}.json`);
  }

  async generate<S extends z.ZodType>(
    req: StructuredRequest<S>,
  ): Promise<StructuredResult<z.output<S>>> {
    const { mode, inner } = this.options;
    if (mode === 'live') return this.requireInner(inner).generate(req);

    const key = cassetteKey(req);
    const path = this.pathFor(req.task, key);

    if (mode === 'replay') {
      let raw: string;
      try {
        raw = await readFile(path, 'utf8');
      } catch {
        throw new LlmError('cassette_missing', `No cassette for task "${req.task}". Re-record.`, {
          task: req.task,
          path,
        });
      }
      const file = cassetteFileSchema.parse(JSON.parse(raw));
      if (file.key !== key) {
        throw new LlmError('cassette_missing', 'Cassette key mismatch (prefix collision)', {
          path,
        });
      }
      const parsed = req.schema.safeParse(file.output);
      if (!parsed.success) {
        throw new LlmError('invalid_output', 'Cassette output no longer matches the schema', {
          path,
        });
      }
      // Latency and usage are those of the recorded call: replay timing means nothing.
      return {
        output: parsed.data,
        meta: {
          model: file.model,
          latencyMs: file.recordedLatencyMs,
          source: 'cassette',
          ...(file.usage !== null && file.usage),
        },
      };
    }

    const result = await this.requireInner(inner).generate(req);
    const file: z.infer<typeof cassetteFileSchema> = {
      key,
      task: req.task,
      messages: [...req.messages],
      output: result.output,
      model: result.meta.model,
      recordedLatencyMs: result.meta.latencyMs,
      usage:
        result.meta.inputTokens === undefined || result.meta.outputTokens === undefined
          ? null
          : {
              inputTokens: result.meta.inputTokens,
              outputTokens: result.meta.outputTokens,
              cacheReadTokens: result.meta.cacheReadTokens ?? 0,
              cacheWriteTokens: result.meta.cacheWriteTokens ?? 0,
            },
    };
    await mkdir(join(this.options.dir, req.task), { recursive: true });
    await writeFile(path, `${JSON.stringify(file, null, 2)}\n`, 'utf8');
    return result;
  }

  private requireInner(inner: StructuredLlm | undefined): StructuredLlm {
    if (inner === undefined) {
      throw new LlmError(
        'provider_error',
        `Cassette mode "${this.options.mode}" needs a live client`,
      );
    }
    return inner;
  }
}
