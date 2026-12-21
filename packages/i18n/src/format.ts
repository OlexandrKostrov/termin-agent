import type { Locale } from '@termin/domain';
import { BERLIN, type IsoWeekday } from '@termin/time-de';

/**
 * User-facing formatting of facts, via the platform's Intl (CLDR) data.
 * Facts are never machine-translated: they are rendered from data.
 */

const dateFormatters = new Map<Locale, Intl.DateTimeFormat>();
const weekdayFormatters = new Map<Locale, Intl.DateTimeFormat>();
const listFormatters = new Map<Locale, Intl.ListFormat>();

function cached<K, V>(map: Map<K, V>, key: K, make: () => V): V {
  let v = map.get(key);
  if (v === undefined) {
    v = make();
    map.set(key, v);
  }
  return v;
}

/** Noon UTC is the same calendar day in Berlin all year round. */
function calendarDay(isoDate: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate))
    throw new RangeError(`Expected YYYY-MM-DD: "${isoDate}"`);
  const d = new Date(`${isoDate}T12:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== isoDate) {
    throw new RangeError(`Invalid date "${isoDate}"`);
  }
  return d;
}

/** "Thursday, 26 November" / "четвер, 26 листопада" / "giovedì 26 novembre". */
export function formatDate(isoDate: string, locale: Locale): string {
  const fmt = cached(
    dateFormatters,
    locale,
    () =>
      new Intl.DateTimeFormat(locale, {
        timeZone: BERLIN,
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      }),
  );
  return fmt.format(calendarDay(isoDate));
}

/** Localised weekday name for an ISO weekday (1 = Monday). */
export function weekdayName(weekday: IsoWeekday, locale: Locale): string {
  const fmt = cached(
    weekdayFormatters,
    locale,
    () => new Intl.DateTimeFormat(locale, { timeZone: BERLIN, weekday: 'long' }),
  );
  // 2024-01-01 was a Monday.
  return fmt.format(calendarDay(`2024-01-0${weekday}`));
}

/**
 * Times stay "HH:mm" (24h) in every supported locale: it is how all seven
 * languages write clock times in a medical context, and it can't be misread.
 */
export function formatTime(hhmm: string): string {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(hhmm)) throw new RangeError(`Expected HH:mm: "${hhmm}"`);
  return hhmm;
}

/** "Monday and Wednesday" / "poniedziałek i środa". */
export function formatList(items: readonly string[], locale: Locale): string {
  const fmt = cached(
    listFormatters,
    locale,
    () => new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' }),
  );
  return fmt.format(items);
}
