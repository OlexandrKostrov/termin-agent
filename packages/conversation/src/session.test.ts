import { CATALOG } from '@termin/i18n';
import { EMPTY_DRAFT, type Draft } from '@termin/intake';
import { ScriptedLlm, type ScriptedReply, type StructuredRequest } from '@termin/llm';
import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { SESSION_PHASES, sessionMachine } from './session-machine.js';
import { Session } from './session.js';

const NOW = '2026-12-21T09:00:00+01:00'; // Monday

/** A scripted translator: looks up the masked text in a dictionary. */
function dictionary(entries: Record<string, string>): ScriptedReply {
  return {
    fn: (req: StructuredRequest<z.ZodType>) => {
      const { text } = JSON.parse(req.messages[0]?.content ?? '{}') as { text: string };
      const translation = entries[text];
      if (translation === undefined) throw new Error(`No scripted translation for ${text}`);
      return { translation };
    },
  };
}

const nextWeekAfter15: Draft = {
  ...EMPTY_DRAFT,
  when: { ...EMPTY_DRAFT.when, kind: 'next_week' },
  earliestStart: '15:00',
  visitKind: 'general',
};

describe('sessionMachine', () => {
  it('starts with the language choice and has two terminals', () => {
    expect(sessionMachine.initial).toBe('choosing_language');
    expect(sessionMachine.terminalStates).toEqual(['submitted', 'cancelled']);
    expect(sessionMachine.canTransition('choosing_language', 'confirming')).toBe(false);
    for (const s of SESSION_PHASES) {
      if (!sessionMachine.isTerminal(s))
        expect(sessionMachine.canTransition(s, 'cancelled')).toBe(true);
    }
  });
});

describe('Session', () => {
  it('offers every language in its own name', () => {
    const options = Session.languageOptions();
    expect(options.map((o) => o.locale)).toEqual(['de', 'en', 'es', 'fr', 'it', 'pl', 'uk']);
    expect(options.find((o) => o.locale === 'uk')?.name).toBe(CATALOG.uk.languageName);
  });

  it('runs a Ukrainian intake through the German pivot to a confirmation', async () => {
    const translate = dictionary({
      'Терапевт наступного тижня після ⟦1⟧': 'Hausarzt nächste Woche nach ⟦1⟧',
      'Waren Sie schon einmal in dieser Praxis?': 'Ви вже бували в цій практиці?',
      'Ні, вперше': 'Nein, zum ersten Mal',
    });
    const llm = new ScriptedLlm({
      translate: [translate, translate, translate],
      intake: [
        { ...nextWeekAfter15, questionDe: 'Waren Sie schon einmal in dieser Praxis?' },
        { ...nextWeekAfter15, newPatient: true },
      ],
    });
    const s = new Session({ llm, now: () => NOW });
    expect(s.selectLanguage('uk')).toMatchObject({ kind: 'greeting', text: CATALOG.uk.greeting });

    const q = await s.send('Терапевт наступного тижня після 15:00');
    expect(q).toMatchObject({ kind: 'question', text: 'Ви вже бували в цій практиці?' });

    const c = await s.send('Ні, вперше');
    expect(c.kind).toBe('confirmation');
    expect(c.text).toContain('15:00');
    expect(c.text).toContain('28 грудня');
    expect(s.phase).toBe('confirming');

    // The intake agent saw only German, with the greeting excluded.
    const lastIntake = llm.calls.filter((r) => r.task === 'intake').at(-1);
    expect(lastIntake?.messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user']);
    expect(lastIntake?.messages[2]?.content).toBe('Nein, zum ersten Mal');

    const confirmed = s.confirm();
    expect(confirmed).toEqual({
      userLocale: 'uk',
      originalText: 'Терапевт наступного тижня після 15:00\nНі, вперше',
      constraints: {
        dateRange: { from: '2026-12-28', to: '2027-01-03' },
        earliestStart: '15:00',
        excludedWeekdays: [],
        excludedDates: [],
      },
      visit: { kind: 'general', newPatient: true, shareDetail: false },
      unsupported: [],
    });
    expect(s.phase).toBe('submitted');
    expect(s.transcript.map((e) => e.source)).toEqual([
      'catalog',
      'user',
      'translated',
      'user',
      'catalog',
    ]);
    expect(llm.remaining()).toEqual({});
  });

  it('back-translates the visit reason and unsupported wishes for the user to check', async () => {
    const translate = dictionary({
      'GP next week after ⟦1⟧, new patient, sore throat, you may say so, ideally Dr Weber':
        'Hausarzt nächste Woche nach ⟦1⟧, Neupatient, Halsschmerzen, dürfen Sie sagen, am liebsten Dr. Weber',
      Halsschmerzen: 'sore throat',
      'am liebsten Dr. Weber': 'ideally Dr Weber',
    });
    const llm = new ScriptedLlm({
      translate: [translate, translate, translate],
      intake: [
        {
          ...nextWeekAfter15,
          newPatient: true,
          detailDe: 'Halsschmerzen',
          shareDetail: true,
          unsupported: ['am liebsten Dr. Weber'],
        },
      ],
    });
    const s = new Session({ llm, now: () => NOW });
    s.selectLanguage('en');
    const c = await s.send(
      'GP next week after 15:00, new patient, sore throat, you may say so, ideally Dr Weber',
    );
    expect(c.kind === 'confirmation' && c.lines).toEqual([
      'Please check before I call:',
      'Dates: Monday, December 28 – Sunday, January 3',
      'Start no earlier than 15:00',
      'Appointment: general consultation',
      'This is your first visit to this practice',
      'I will say in German: “Halsschmerzen”',
      '(meaning: sore throat)',
      "I can't take these wishes into account yet: “ideally Dr Weber”",
      'Is everything correct? Shall I call?',
    ]);
    expect(s.confirm().visit).toEqual({
      kind: 'general',
      newPatient: true,
      shareDetail: true,
      detailDe: 'Halsschmerzen',
      detail: 'sore throat',
    });
  });

  it('asks the user to rephrase when translation loses a fact', async () => {
    const llm = new ScriptedLlm({ translate: [{ translation: 'nach dem Mittag' }] });
    const s = new Session({ llm, now: () => NOW });
    s.selectLanguage('fr');
    const r = await s.send('après 15:00');
    expect(r).toEqual({ kind: 'retry', text: CATALOG.fr.translationFailed, timings: {} });
    expect(s.phase).toBe('intake');
    expect(s.transcript.at(-2)).toMatchObject({ role: 'user', de: null });
  });

  it('falls back to a fixed catalog question when the agent asks none', async () => {
    const llm = new ScriptedLlm({
      translate: [{ translation: 'Hallo' }],
      intake: [{ ...EMPTY_DRAFT }],
    });
    const s = new Session({ llm, now: () => NOW });
    s.selectLanguage('pl');
    expect(await s.send('Cześć')).toMatchObject({ kind: 'question', text: CATALOG.pl.ask.when });
    expect(s.transcript.at(-1)).toMatchObject({ de: CATALOG.de.ask.when, source: 'catalog' });
  });

  it('falls back to the catalog when the question translation is rejected', async () => {
    const llm = new ScriptedLlm({
      translate: [{ translation: 'Termin' }, { translation: 'Dopo ⟦2⟧?' }],
      intake: [{ ...nextWeekAfter15, questionDe: 'Nach 15:00?' }],
    });
    const s = new Session({ llm, now: () => NOW });
    s.selectLanguage('it');
    expect(await s.send('appuntamento')).toMatchObject({ text: CATALOG.it.ask.newPatient });
  });

  it('German users skip translation entirely', async () => {
    const llm = new ScriptedLlm({
      intake: [{ ...nextWeekAfter15, questionDe: 'Waren Sie schon einmal dort?' }],
    });
    const s = new Session({ llm, now: () => NOW });
    s.selectLanguage('de');
    expect(await s.send('Hausarzt nächste Woche nach 15 Uhr')).toMatchObject({
      text: 'Waren Sie schon einmal dort?',
    });
    expect(s.transcript.at(-1)?.source).toBe('agent');
  });

  it('treats free text while confirming as a correction, never as a yes', async () => {
    const complete = { ...nextWeekAfter15, newPatient: false };
    const llm = new ScriptedLlm({ intake: [complete, { ...complete, earliestStart: '16:00' }] });
    const s = new Session({ llm, now: () => NOW });
    s.selectLanguage('de');
    await s.send('Hausarzt nächste Woche nach 15 Uhr, war schon da');
    expect(s.phase).toBe('confirming');
    const again = await s.send('Ja, aber doch erst ab 16 Uhr');
    expect(again.text).toContain('16:00');
    expect(s.phase).toBe('confirming');
    expect(s.confirm().constraints.earliestStart).toBe('16:00');
  });

  it('rejects actions out of order', async () => {
    const s = new Session({ llm: new ScriptedLlm({}), now: () => NOW });
    await expect(s.send('hi')).rejects.toMatchObject({ code: 'ILLEGAL_TRANSITION' });
    s.selectLanguage('en');
    expect(() => s.confirm()).toThrow(expect.objectContaining({ code: 'ILLEGAL_TRANSITION' }));
    expect(() => s.selectLanguage('de')).toThrow();
    s.cancel();
    expect(s.phase).toBe('cancelled');
  });
});
