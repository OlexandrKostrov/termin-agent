import type { Constraints, Locale, Visit } from '@termin/domain';
import { messages } from './catalog.js';
import { formatDate, formatList, formatTime, weekdayName } from './format.js';

export interface ConfirmationInput {
  readonly constraints: Constraints;
  readonly visit: Visit;
  /**
   * Back-translation of `visit.detailDe` into the user's language, so they
   * can check what will be said. A model-generated aid, labelled as such.
   */
  readonly detailMeaning?: string | undefined;
  /** The user's own words for wishes the system cannot represent yet. */
  readonly unsupported: readonly string[];
}

/**
 * What the user confirms before the call, as lines of text in their
 * language. Rendered deterministically from the parsed data: what the user
 * reads is exactly what the agent will act on. Nothing here passes through
 * machine translation except the clearly labelled `detailMeaning`.
 */
export function renderConfirmation(input: ConfirmationInput, locale: Locale): string[] {
  const m = messages(locale).confirm;
  const { constraints: c, visit } = input;
  const lines: string[] = [m.title];

  lines.push(
    c.dateRange.from === c.dateRange.to
      ? m.singleDate(formatDate(c.dateRange.from, locale))
      : m.dateRange(formatDate(c.dateRange.from, locale), formatDate(c.dateRange.to, locale)),
  );
  if (c.earliestStart !== undefined) lines.push(m.earliest(formatTime(c.earliestStart)));
  if (c.latestStart !== undefined) lines.push(m.latest(formatTime(c.latestStart)));
  if (c.excludedWeekdays.length > 0) {
    const days = [...c.excludedWeekdays].sort((a, b) => a - b).map((d) => weekdayName(d, locale));
    lines.push(m.excludedWeekdays(formatList(days, locale)));
  }
  if (c.excludedDates.length > 0) {
    const dates = [...c.excludedDates].sort().map((d) => formatDate(d, locale));
    lines.push(m.excludedDates(formatList(dates, locale)));
  }

  lines.push(m.visit(messages(locale).visitKinds[visit.kind]));
  lines.push(visit.newPatient ? m.newPatient : m.returningPatient);

  if (visit.shareDetail && visit.detailDe !== undefined) {
    lines.push(m.detailWillSay(visit.detailDe));
    if (input.detailMeaning !== undefined) lines.push(m.detailMeaning(input.detailMeaning));
  } else if (visit.detail !== undefined) {
    lines.push(m.detailNotShared);
  }

  if (input.unsupported.length > 0) {
    lines.push(
      m.unsupported(
        formatList(
          input.unsupported.map((u) => `“${u}”`),
          locale,
        ),
      ),
    );
  }

  lines.push(m.question);
  return lines;
}
