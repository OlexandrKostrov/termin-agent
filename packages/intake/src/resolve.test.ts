import { constraintsSchema } from '@termin/domain';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { EMPTY_DRAFT, VISIT_KINDS, type Draft } from './draft.js';
import { MAX_HORIZON_DAYS, resolveDraft } from './resolve.js';

const THU = '2026-12-24T10:00:00+01:00';
const base: Draft = {
  ...EMPTY_DRAFT,
  when: { ...EMPTY_DRAFT.when, kind: 'next_week' },
  visitKind: 'general',
  newPatient: false,
};
const draft = (patch: Partial<Draft>, when?: Partial<Draft['when']>): Draft => ({
  ...base,
  ...patch,
  when: { ...base.when, ...when },
});

describe('resolveDraft', () => {
  it('resolves "next week after 15:00, not Wednesday"', () => {
    const r = resolveDraft(draft({ earliestStart: '15:00', excludedWeekdays: [3, 3] }), THU);
    expect(r).toEqual({
      complete: true,
      constraints: {
        dateRange: { from: '2026-12-28', to: '2027-01-03' },
        earliestStart: '15:00',
        excludedWeekdays: [3],
        excludedDates: [],
      },
      visit: { kind: 'general', newPatient: false, shareDetail: false },
    });
  });

  it('starts "this week" today, not on Monday', () => {
    const r = resolveDraft(draft({}, { kind: 'this_week' }), THU);
    expect(r.complete && r.constraints.dateRange).toEqual({ from: '2026-12-24', to: '2026-12-27' });
  });

  it('resolves weeks ahead and explicit dates', () => {
    const inTwo = resolveDraft(draft({}, { kind: 'in_weeks', weeks: 2 }), THU);
    expect(inTwo.complete && inTwo.constraints.dateRange.from).toBe('2027-01-04');
    const single = resolveDraft(draft({}, { kind: 'single_date', date: '2027-01-07' }), THU);
    expect(single.complete && single.constraints.dateRange).toEqual({
      from: '2027-01-07',
      to: '2027-01-07',
    });
  });

  it('clips a long range to the horizon', () => {
    const r = resolveDraft(
      draft({}, { kind: 'date_range', from: '2027-01-01', to: '2028-01-01' }),
      THU,
    );
    expect(r.complete && r.constraints.dateRange.to).toBe('2027-06-22');
  });

  it('lists everything missing instead of guessing', () => {
    expect(resolveDraft(EMPTY_DRAFT, THU)).toEqual({
      complete: false,
      missing: ['when', 'visitKind', 'newPatient'],
      problems: [],
    });
    const withReason = resolveDraft(draft({ detailDe: 'Halsschmerzen' }), THU);
    expect(withReason).toMatchObject({ complete: false, missing: ['shareDetail'] });
  });

  it('keeps a confirmed reason only with permission', () => {
    const shared = resolveDraft(draft({ detailDe: ' Halsschmerzen ', shareDetail: true }), THU);
    expect(shared.complete && shared.visit).toEqual({
      kind: 'general',
      newPatient: false,
      shareDetail: true,
      detailDe: 'Halsschmerzen',
    });
    const private_ = resolveDraft(draft({ detailDe: 'Halsschmerzen', shareDetail: false }), THU);
    expect(private_.complete && private_.visit.shareDetail).toBe(false);
  });

  it.each<[string, Partial<Draft>, Partial<Draft['when']>, string]>([
    ['bad time', { earliestStart: '3pm' }, {}, 'INVALID_TIME'],
    ['inverted times', { earliestStart: '16:00', latestStart: '09:00' }, {}, 'TIMES_INVERTED'],
    ['bad weekday', { excludedWeekdays: [0] }, {}, 'INVALID_WEEKDAY'],
    ['bad excluded date', { excludedDates: ['31.12.'] }, {}, 'INVALID_DATE'],
    ['past date', {}, { kind: 'single_date', date: '2026-12-01' }, 'IN_PAST'],
    ['bad date', {}, { kind: 'single_date', date: '2026-02-30' }, 'INVALID_DATE'],
    [
      'reversed range',
      {},
      { kind: 'date_range', from: '2027-01-09', to: '2027-01-02' },
      'INVALID_DATE',
    ],
    ['far future', {}, { kind: 'single_date', date: '2027-12-01' }, 'TOO_FAR'],
    ['weeks out of bounds', {}, { kind: 'in_weeks', weeks: 40 }, 'TOO_FAR'],
    ['weeks missing', {}, { kind: 'in_weeks', weeks: null }, 'TOO_FAR'],
    ['all days excluded', { excludedWeekdays: [1, 2, 3, 4, 5, 6, 7] }, {}, 'NO_DAY_LEFT'],
  ])('reports %s as a problem to re-ask', (_name, patch, when, code) => {
    const r = resolveDraft(draft(patch, when), THU);
    expect(r.complete).toBe(false);
    expect(!r.complete && r.problems.map((p) => p.code)).toContain(code);
    expect(!r.complete && r.problems.every((p) => p.field === 'when')).toBe(true);
  });
});

describe('resolveDraft properties', () => {
  const nowArb = fc
    .date({ min: new Date('2025-01-01'), max: new Date('2030-12-31'), noInvalidDate: true })
    .map((d) => d.toISOString());
  const time = fc.option(
    fc
      .tuple(fc.integer({ min: 0, max: 23 }), fc.integer({ min: 0, max: 59 }))
      .map(([h, m]) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`),
  );
  const draftArb: fc.Arbitrary<Draft> = fc.record({
    when: fc.record({
      kind: fc.constantFrom(
        'unknown',
        'this_week',
        'next_week',
        'in_weeks',
        'date_range',
        'single_date',
      ),
      weeks: fc.option(fc.integer({ min: -2, max: 20 })),
      from: fc.option(
        fc
          .date({ min: new Date('2024-06-01'), max: new Date('2032-01-01'), noInvalidDate: true })
          .map((d) => d.toISOString().slice(0, 10)),
      ),
      to: fc.option(
        fc
          .date({ min: new Date('2024-06-01'), max: new Date('2032-01-01'), noInvalidDate: true })
          .map((d) => d.toISOString().slice(0, 10)),
      ),
      date: fc.option(
        fc
          .date({ min: new Date('2024-06-01'), max: new Date('2032-01-01'), noInvalidDate: true })
          .map((d) => d.toISOString().slice(0, 10)),
      ),
    }),
    earliestStart: time,
    latestStart: time,
    excludedWeekdays: fc.array(fc.integer({ min: 0, max: 8 }), { maxLength: 8 }),
    excludedDates: fc.constant([]),
    visitKind: fc.option(fc.constantFrom(...VISIT_KINDS)),
    newPatient: fc.option(fc.boolean()),
    detailDe: fc.option(fc.constantFrom('Halsschmerzen', '  ')),
    shareDetail: fc.option(fc.boolean()),
    unsupported: fc.constant([]),
    questionDe: fc.constant(null),
  });

  it('a complete resolution is always valid, upcoming, within the horizon and bookable', () => {
    fc.assert(
      fc.property(draftArb, nowArb, (d, now) => {
        const r = resolveDraft(d, now);
        if (!r.complete) {
          expect(r.missing.length + r.problems.length).toBeGreaterThan(0);
          return;
        }
        const today = new Date(now).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
        const horizon = new Date(
          Date.parse(now) + MAX_HORIZON_DAYS * 86_400_000,
        ).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
        expect(constraintsSchema.safeParse(r.constraints).success).toBe(true);
        expect(r.constraints.dateRange.from >= today).toBe(true);
        expect(r.constraints.dateRange.to <= horizon).toBe(true);
        expect(r.constraints.excludedWeekdays.length).toBeLessThan(7);
        // Never invents what the user did not say.
        expect(r.constraints.earliestStart).toBe(d.earliestStart ?? undefined);
        expect(r.constraints.latestStart).toBe(d.latestStart ?? undefined);
        expect(r.visit.kind).toBe(d.visitKind);
        expect(r.visit.newPatient).toBe(d.newPatient);
        if (r.visit.shareDetail) expect(d.shareDetail).toBe(true);
      }),
    );
  });
});
