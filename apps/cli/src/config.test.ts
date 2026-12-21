import { CassetteLlm, ScriptedLlm } from '@termin/llm';
import { describe, expect, it } from 'vitest';
import { llmFor, parseArgs } from './config.js';

describe('parseArgs', () => {
  it('reads flags with defaults', () => {
    expect(parseArgs([], {})).toEqual({
      mode: 'live',
      cassettes: 'evals/cassettes',
      verbose: false,
    });
    expect(
      parseArgs(['--lang=uk', '--now=2026-12-21T09:00:00+01:00', '--llm=replay', '--verbose'], {}),
    ).toEqual({
      mode: 'replay',
      cassettes: 'evals/cassettes',
      locale: 'uk',
      now: '2026-12-21T09:00:00+01:00',
      verbose: true,
    });
    expect(parseArgs([], { TERMIN_LLM: 'record' }).mode).toBe('record');
  });

  it.each([['--lang=ru'], ['--llm=cheap'], ['--now=tomorrow'], ['--colour=red'], ['uk']])(
    'rejects %s',
    (arg) => {
      expect(() => parseArgs([arg], {})).toThrow();
    },
  );
});

describe('llmFor', () => {
  it('never builds a live client in replay mode', () => {
    let built = false;
    const llm = llmFor(parseArgs(['--llm=replay'], {}), () => {
      built = true;
      return new ScriptedLlm({});
    });
    expect(llm).toBeInstanceOf(CassetteLlm);
    expect(built).toBe(false);
    llmFor(parseArgs(['--llm=record'], {}), () => {
      built = true;
      return new ScriptedLlm({});
    });
    expect(built).toBe(true);
  });
});
