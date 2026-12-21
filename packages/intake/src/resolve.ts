import {
  clockTimeSchema,
  constraintsSchema,
  isoDateSchema,
  type Constraints,
  type Visit,
} from '@termin/domain';
import { dateInBerlin, instantInBerlin, isoWeekRange, type IsoWeekday } from '@termin/time-de';
import type { Draft } from './draft.js';

export type MissingField = 'when' | 'visitKind' | 'newPatient' | 'shareDetail';

export type ProblemCode =
  | 'INVALID_DATE'
  | 'INVALID_TIME'
  | 'INVALID_WEEKDAY'
  | 'IN_PAST'
  | 'TOO_FAR'
  | 'TIMES_INVERTED'
  | 'NO_DAY_LEFT';

export interface Problem {
  readonly code: ProblemCode;
  /** The question to re-ask to fix it. */
  readonly field: MissingField;
  readonly value?: string;
}

export type IntakeVisit = Pick<Visit, 'kind' | 'newPatient' | 'shareDetail'> & {
  readonly detailDe?: string;
};

export type Resolution =
  | { readonly complete: true; readonly constraints: Constraints; readonly visit: IntakeVisit }
  | {
      readonly complete: false;
      readonly missing: readonly MissingField[];
      readonly problems: readonly Problem[];
    };

/** How far ahead we book. Longer horizons are usually a misunderstanding. */
export const MAX_HORIZON_DAYS = 180;
const MAX_WEEKS_AHEAD = 12;

const isDate = (s: string | null): s is string => s !== null && isoDateSchema.safeParse(s).success;

/**
 * Deterministic: draft + now → Constraints, or the list of what is missing.
 * Never guesses: anything unusable becomes a problem to re-ask.
 */
export function resolveDraft(draft: Draft, nowIso: string): Resolution {
  const now = instantInBerlin(nowIso);
  const today = now.toISODate();
  const horizon = now.plus({ days: MAX_HORIZON_DAYS }).toISODate();
  const missing: MissingField[] = [];
  const problems: Problem[] = [];

  // ── when ──
  let range: { from: string; to: string } | undefined;
  const w = draft.when;
  switch (w.kind) {
    case 'unknown':
      missing.push('when');
      break;
    case 'this_week':
      range = isoWeekRange(now, 0);
      break;
    case 'next_week':
      range = isoWeekRange(now, 1);
      break;
    case 'in_weeks':
      if (w.weeks === null || w.weeks < 0 || w.weeks > MAX_WEEKS_AHEAD) {
        problems.push({ code: 'TOO_FAR', field: 'when', value: String(w.weeks) });
      } else {
        range = isoWeekRange(now, w.weeks);
      }
      break;
    case 'date_range':
      if (!isDate(w.from) || !isDate(w.to) || w.from > w.to) {
        problems.push({
          code: 'INVALID_DATE',
          field: 'when',
          value: `${String(w.from)}..${String(w.to)}`,
        });
      } else {
        range = { from: w.from, to: w.to };
      }
      break;
    case 'single_date':
      if (!isDate(w.date)) {
        problems.push({ code: 'INVALID_DATE', field: 'when', value: String(w.date) });
      } else {
        range = { from: w.date, to: w.date };
      }
      break;
  }
  if (range !== undefined) {
    if (range.to < today) {
      problems.push({ code: 'IN_PAST', field: 'when', value: range.to });
      range = undefined;
    } else if (range.from > horizon) {
      problems.push({ code: 'TOO_FAR', field: 'when', value: range.from });
      range = undefined;
    } else {
      // "This week" on a Thursday starts today, not on Monday.
      range = {
        from: range.from < today ? today : range.from,
        to: range.to > horizon ? horizon : range.to,
      };
    }
  }

  // ── times ──
  const time = (v: string | null): string | undefined => {
    if (v === null) return undefined;
    if (clockTimeSchema.safeParse(v).success) return v;
    problems.push({ code: 'INVALID_TIME', field: 'when', value: v });
    return undefined;
  };
  const earliestStart = time(draft.earliestStart);
  const latestStart = time(draft.latestStart);
  if (earliestStart !== undefined && latestStart !== undefined && earliestStart > latestStart) {
    problems.push({
      code: 'TIMES_INVERTED',
      field: 'when',
      value: `${earliestStart}>${latestStart}`,
    });
  }

  // ── exclusions ──
  const excludedWeekdays: IsoWeekday[] = [];
  for (const d of new Set(draft.excludedWeekdays)) {
    if (Number.isInteger(d) && d >= 1 && d <= 7) excludedWeekdays.push(d as IsoWeekday);
    else problems.push({ code: 'INVALID_WEEKDAY', field: 'when', value: String(d) });
  }
  excludedWeekdays.sort((a, b) => a - b);
  const excludedDates: string[] = [];
  for (const d of new Set(draft.excludedDates)) {
    if (isDate(d)) excludedDates.push(d);
    else problems.push({ code: 'INVALID_DATE', field: 'when', value: d });
  }
  excludedDates.sort();

  if (range !== undefined && !hasAllowedDay(range, excludedWeekdays, excludedDates)) {
    problems.push({ code: 'NO_DAY_LEFT', field: 'when' });
  }

  // ── visit ──
  if (draft.visitKind === null) missing.push('visitKind');
  if (draft.newPatient === null) missing.push('newPatient');
  const detailDe = draft.detailDe?.trim() ?? '';
  if (detailDe !== '' && draft.shareDetail === null) missing.push('shareDetail');

  if (
    missing.length > 0 ||
    problems.length > 0 ||
    range === undefined ||
    draft.visitKind === null ||
    draft.newPatient === null
  ) {
    return { complete: false, missing, problems };
  }

  const constraints = constraintsSchema.parse({
    dateRange: range,
    ...(earliestStart !== undefined && { earliestStart }),
    ...(latestStart !== undefined && { latestStart }),
    excludedWeekdays,
    excludedDates,
  });
  const visit: IntakeVisit = {
    kind: draft.visitKind,
    newPatient: draft.newPatient,
    shareDetail: detailDe !== '' && draft.shareDetail === true,
    ...(detailDe !== '' && { detailDe }),
  };
  return { complete: true, constraints, visit };
}

function hasAllowedDay(
  range: { from: string; to: string },
  weekdays: readonly IsoWeekday[],
  dates: readonly string[],
): boolean {
  const end = dateInBerlin(range.to);
  for (let d = dateInBerlin(range.from); d <= end; d = d.plus({ days: 1 })) {
    if (!weekdays.includes(d.weekday) && !dates.includes(d.toISODate())) return true;
  }
  return false;
}
