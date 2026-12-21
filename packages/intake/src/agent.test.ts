import { ScriptedLlm } from '@termin/llm';
import { describe, expect, it } from 'vitest';
import { checkQuotes, runIntake, toMessages, type IntakeTurn } from './agent.js';
import { EMPTY_DRAFT, type Draft } from './draft.js';

const NOW = '2026-12-21T09:00:00+01:00';

describe('toMessages', () => {
  it('prefixes today’s date, merges consecutive turns and maps roles', () => {
    const turns: IntakeTurn[] = [
      { role: 'user', textDe: 'Hausarzt' },
      { role: 'user', textDe: 'nächste Woche' },
      { role: 'agent', textDe: 'Wofür ist der Termin?' },
      { role: 'user', textDe: 'Check-up' },
    ];
    expect(toMessages(turns, NOW)).toEqual([
      {
        role: 'user',
        content:
          '[Kontext: Heute ist Montag, 2026-12-21, Zeitzone Europe/Berlin.]\nHausarzt\nnächste Woche',
      },
      { role: 'assistant', content: 'Wofür ist der Termin?' },
      { role: 'user', content: 'Check-up' },
    ]);
  });

  it('requires the user to open and close the conversation', () => {
    expect(() => toMessages([{ role: 'agent', textDe: 'Hallo' }], NOW)).toThrow(RangeError);
    expect(() =>
      toMessages(
        [
          { role: 'user', textDe: 'a' },
          { role: 'agent', textDe: 'b' },
        ],
        NOW,
      ),
    ).toThrow(RangeError);
    expect(() => toMessages([], NOW)).toThrow(RangeError);
  });
});

describe('checkQuotes', () => {
  const turns: IntakeTurn[] = [
    { role: 'user', textDe: 'Am liebsten bei Frau Dr. Weber,   bitte.' },
    { role: 'agent', textDe: 'Gerne barrierefrei?' },
  ];
  it('accepts quotes ignoring case, spacing and quote marks', () => {
    expect(checkQuotes(['„bei frau Dr. Weber“'], turns)).toEqual([
      { text: '„bei frau Dr. Weber“', verbatim: true },
    ]);
  });
  it('keeps paraphrases, flagged, and never quotes the agent', () => {
    expect(checkQuotes(['Ärztin Weber', 'barrierefrei', '', 'Ärztin Weber'], turns)).toEqual([
      { text: 'Ärztin Weber', verbatim: false },
      { text: 'barrierefrei', verbatim: false },
    ]);
  });
});

describe('runIntake', () => {
  it('resolves a complete draft deterministically', async () => {
    const draft: Draft = {
      ...EMPTY_DRAFT,
      when: { ...EMPTY_DRAFT.when, kind: 'next_week' },
      earliestStart: '15:00',
      excludedWeekdays: [3],
      visitKind: 'general',
      newPatient: false,
      unsupported: ['bei Dr. Weber'],
    };
    const llm = new ScriptedLlm({ intake: [draft] });
    const r = await runIntake(llm, {
      turns: [{ role: 'user', textDe: 'Nächste Woche nach 15:00, nicht Mittwoch, bei Dr. Weber.' }],
      now: NOW,
    });
    expect(r.resolution).toMatchObject({
      complete: true,
      constraints: { dateRange: { from: '2026-12-28', to: '2027-01-03' }, excludedWeekdays: [3] },
    });
    expect(r.unsupported).toEqual([{ text: 'bei Dr. Weber', verbatim: true }]);
    expect(llm.calls[0]?.task).toBe('intake');
  });
});
