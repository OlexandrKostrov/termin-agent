import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type Anthropic from '@anthropic-ai/sdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { AnthropicLlm } from './anthropic.js';
import { CassetteLlm, cassetteKey } from './cassette.js';
import { ScriptedLlm } from './fake.js';
import { MeteredLlm, OPUS_5_5_PRICING, costUsd } from './metered.js';
import { LlmError, type StructuredRequest } from './types.js';

const schema = z.object({ german: z.string() });
const req: StructuredRequest<typeof schema> = {
  task: 'translate',
  system: 'Translate to German.',
  messages: [{ role: 'user', content: 'Hello' }],
  schema,
};

function fakeClient(response: unknown): { client: Anthropic; parse: ReturnType<typeof vi.fn> } {
  const parse = vi.fn().mockResolvedValue(response);
  return { client: { beta: { messages: { parse } } } as unknown as Anthropic, parse };
}

const ok = {
  stop_reason: 'end_turn',
  model: 'claude-opus-5-5',
  parsed_output: { german: 'Hallo' },
  usage: { input_tokens: 10, output_tokens: 3, cache_read_input_tokens: 0 },
};

describe('AnthropicLlm', () => {
  it('sends a cached system prompt, effort, schema format and fallbacks', async () => {
    const { client, parse } = fakeClient(ok);
    const llm = new AnthropicLlm({ client, effort: 'low' });
    const result = await llm.generate(req);
    expect(result.output).toEqual({ german: 'Hallo' });
    expect(result.meta).toMatchObject({
      source: 'live',
      model: 'claude-opus-5-5',
      inputTokens: 10,
    });
    const params = parse.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(params).toMatchObject({
      model: 'claude-opus-5-5',
      max_tokens: 16_000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: [
        { type: 'text', text: 'Translate to German.', cache_control: { type: 'ephemeral' } },
      ],
      messages: [{ role: 'user', content: 'Hello' }],
      output_config: { effort: 'low' },
    });
  });

  it('applies a per-task effort override', async () => {
    const { client, parse } = fakeClient(ok);
    await new AnthropicLlm({ client, taskEffort: { translate: 'low' } }).generate(req);
    await new AnthropicLlm({ client, taskEffort: { intake: 'high' } }).generate(req);
    const efforts = parse.mock.calls.map(
      (c) => (c[0] as { output_config: { effort: string } }).output_config.effort,
    );
    expect(efforts).toEqual(['low', 'medium']);
  });

  it('can turn fallbacks off', async () => {
    const { client, parse } = fakeClient(ok);
    await new AnthropicLlm({ client, fallbacks: false }).generate(req);
    const params = parse.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(params).not.toHaveProperty('fallbacks');
    expect(params).not.toHaveProperty('betas');
  });

  it.each([
    ['refusal', { ...ok, stop_reason: 'refusal', stop_details: { category: 'bio' } }],
    ['truncated', { ...ok, stop_reason: 'max_tokens' }],
    ['invalid_output', { ...ok, parsed_output: { german: 42 } }],
    ['invalid_output', { ...ok, parsed_output: null }],
  ])('maps %s', async (kind, response) => {
    const { client } = fakeClient(response);
    await expect(new AnthropicLlm({ client }).generate(req)).rejects.toMatchObject({ kind });
  });

  it('rethrows non-API errors unchanged', async () => {
    const parse = vi.fn().mockRejectedValue(new TypeError('boom'));
    const client = { beta: { messages: { parse } } } as unknown as Anthropic;
    await expect(new AnthropicLlm({ client }).generate(req)).rejects.toBeInstanceOf(TypeError);
  });
});

describe('cassetteKey', () => {
  it('is stable and sensitive to prompt, messages and schema', () => {
    const k = cassetteKey(req);
    expect(cassetteKey({ ...req })).toBe(k);
    expect(cassetteKey({ ...req, system: 'Other.' })).not.toBe(k);
    expect(cassetteKey({ ...req, messages: [{ role: 'user', content: 'Hi' }] })).not.toBe(k);
    expect(
      cassetteKey({ ...req, schema: z.object({ german: z.string(), x: z.number() }) }),
    ).not.toBe(k);
  });
});

describe('CassetteLlm', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'cassettes-'));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('records, then replays without the inner client', async () => {
    const inner = new ScriptedLlm({ translate: [{ german: 'Hallo' }] });
    await new CassetteLlm({ dir, mode: 'record', inner }).generate(req);
    expect(await readdir(join(dir, 'translate'))).toHaveLength(1);

    const replayed = await new CassetteLlm({ dir, mode: 'replay' }).generate(req);
    expect(replayed.output).toEqual({ german: 'Hallo' });
    expect(replayed.meta).toEqual({ model: 'scripted', latencyMs: 0, source: 'cassette' });
  });

  it('keeps the recorded latency and token usage for reports', async () => {
    const { client } = fakeClient({
      ...ok,
      usage: { ...ok.usage, cache_creation_input_tokens: 5 },
    });
    const inner = new AnthropicLlm({ client });
    const recorded = await new CassetteLlm({ dir, mode: 'record', inner }).generate(req);
    const replayed = await new CassetteLlm({ dir, mode: 'replay' }).generate(req);
    expect(replayed.meta).toEqual({
      model: 'claude-opus-5-5',
      latencyMs: recorded.meta.latencyMs,
      source: 'cassette',
      inputTokens: 10,
      outputTokens: 3,
      cacheReadTokens: 0,
      cacheWriteTokens: 5,
    });
  });

  it('fails loudly on a missing cassette', async () => {
    await expect(new CassetteLlm({ dir, mode: 'replay' }).generate(req)).rejects.toMatchObject({
      kind: 'cassette_missing',
    });
  });

  it('rejects a cassette whose output no longer fits the schema', async () => {
    const inner = new ScriptedLlm({ translate: [{ german: 'Hallo' }] });
    await new CassetteLlm({ dir, mode: 'record', inner }).generate(req);
    // Same key material except the parse step: a stricter schema with an identical JSON Schema.
    const strict = z.object({ german: z.string() }).refine((v) => v.german.length > 10);
    const strictReq = { ...req, schema: strict };
    // A refinement does not change the JSON Schema, so the key matches.
    expect(cassetteKey(strictReq)).toBe(cassetteKey(req));
    await expect(
      new CassetteLlm({ dir, mode: 'replay' }).generate(strictReq),
    ).rejects.toMatchObject({
      kind: 'invalid_output',
    });
  });

  it('passes through in live mode and requires an inner client', async () => {
    const inner = new ScriptedLlm({ translate: [{ german: 'Hallo' }] });
    const live = await new CassetteLlm({ dir, mode: 'live', inner }).generate(req);
    expect(live.meta.source).toBe('scripted');
    await expect(new CassetteLlm({ dir, mode: 'record' }).generate(req)).rejects.toBeInstanceOf(
      LlmError,
    );
  });
});

describe('MeteredLlm', () => {
  it('records each call and prices it', async () => {
    const metered = new MeteredLlm(new ScriptedLlm({ translate: [{ german: 'Hallo' }] }));
    await metered.generate(req);
    expect(metered.calls).toEqual([
      { task: 'translate', meta: { model: 'scripted', latencyMs: 0, source: 'scripted' } },
    ]);
    const meta = {
      model: 'm',
      latencyMs: 1,
      source: 'live' as const,
      inputTokens: 1_000_000,
      outputTokens: 1_000_000,
      cacheReadTokens: 1_000_000,
      cacheWriteTokens: 1_000_000,
    };
    expect(costUsd(meta, OPUS_5_5_PRICING)).toBeCloseTo(29.2);
  });
});

describe('ScriptedLlm', () => {
  it('serves replies in order, supports functions, and tracks leftovers', async () => {
    const llm = new ScriptedLlm({
      translate: [
        { german: 'eins' },
        { fn: (r: StructuredRequest<z.ZodType>) => ({ german: r.messages[0]?.content }) },
      ],
      other: [{ german: 'x' }],
    });
    expect((await llm.generate(req)).output).toEqual({ german: 'eins' });
    expect((await llm.generate(req)).output).toEqual({ german: 'Hello' });
    expect(llm.remaining()).toEqual({ other: 1 });
    expect(llm.calls).toHaveLength(2);
    await expect(llm.generate(req)).rejects.toMatchObject({ kind: 'cassette_missing' });
  });

  it('validates scripted replies against the schema', async () => {
    const llm = new ScriptedLlm({ translate: [{ wrong: true }] });
    await expect(llm.generate(req)).rejects.toMatchObject({ kind: 'invalid_output' });
  });
});
