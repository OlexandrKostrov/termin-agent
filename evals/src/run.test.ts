import type { TranscriptEntry } from '@termin/conversation';
import { EMPTY_DRAFT } from '@termin/intake';
import { ScriptedLlm } from '@termin/llm';
import { describe, expect, it } from 'vitest';
import { CASES } from './cases.js';
import { lostFacts, runCase, summarize, toMarkdown, usageSummary } from './run.js';

describe('usageSummary', () => {
  it('prices calls and reports latency per step', () => {
    const meta = (latencyMs: number) => ({
      model: 'm',
      latencyMs,
      source: 'cassette' as const,
      inputTokens: 1000,
      outputTokens: 500,
    });
    const u = usageSummary([
      { task: 'translate', meta: meta(300) },
      { task: 'translate', meta: meta(100) },
      { task: 'intake', meta: meta(2000) },
    ]);
    expect(u.calls).toBe(3);
    expect(u.costUsd).toBeCloseTo(3 * (0.004 + 0.01));
    expect(u.latency).toEqual([
      { task: 'intake', calls: 1, p50: 2000, max: 2000 },
      { task: 'translate', calls: 2, p50: 300, max: 300 },
    ]);
    const md = toMarkdown(summarize([]), [], u);
    expect(md).toContain('cost at list price: **$0.04**');
    expect(md).toContain('| translate | 2 | 300 | 300 |');
  });
});

describe('cases', () => {
  it('covers every scenario in all seven languages with unique ids', () => {
    expect(CASES).toHaveLength(35);
    expect(new Set(CASES.map((c) => c.id)).size).toBe(35);
  });
  it('keeps the facts identical across languages', () => {
    for (const scenario of new Set(CASES.map((c) => c.scenario))) {
      const facts = CASES.filter((c) => c.scenario === scenario).map((c) =>
        c.turns
          .join(' ')
          .match(/\d+(?::\d+)?/g)
          ?.join(','),
      );
      expect(new Set(facts).size, scenario).toBe(1);
    }
  });
});

describe('lostFacts', () => {
  it('flags facts that did not arrive verbatim in German', () => {
    const t: TranscriptEntry[] = [
      { role: 'user', text: 'after 15:00 on 7.1', de: 'nach 15 Uhr am 7.1', source: 'user' },
      { role: 'user', text: 'at 9', de: null, source: 'user' },
    ];
    expect(lostFacts(t)).toEqual(['15:00']);
  });
});

describe('runCase', () => {
  const c = CASES.find((x) => x.id === 'one-shot.de');
  if (c === undefined) throw new Error('case missing');

  it('grades a correct run', async () => {
    const llm = new ScriptedLlm({
      intake: [
        {
          ...EMPTY_DRAFT,
          when: { ...EMPTY_DRAFT.when, kind: 'next_week' },
          earliestStart: '15:00',
          excludedWeekdays: [3],
          visitKind: 'general',
          newPatient: false,
        },
      ],
    });
    const r = await runCase(llm, c);
    expect(r).toMatchObject({ correct: true, lostFacts: [], droppedWishes: 0, agentTurns: 1 });
    const s = summarize([r]);
    expect(s.gates).toEqual({ factsPreserved: true, noDroppedWishes: true });
    expect(s.byLocale.de).toEqual({ correct: 1, total: 1 });
    expect(toMarkdown(s, [r])).toContain('| de | 1/1 |');
  });

  it('records errors and wrong fields instead of throwing', async () => {
    const r = await runCase(
      new ScriptedLlm({ intake: [{ ...EMPTY_DRAFT, questionDe: 'Wann?' }] }),
      c,
    );
    expect(r.correct).toBe(false);
    expect(r.mismatches).toEqual(['did not reach confirmation']);
    const failed = await runCase(new ScriptedLlm({}), c);
    expect(failed.error).toMatch(/LlmError/);
    expect(toMarkdown(summarize([r, failed]), [r, failed])).toContain('| one-shot.de |');
  });
});
