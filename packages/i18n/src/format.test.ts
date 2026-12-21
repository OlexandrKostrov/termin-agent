import { SUPPORTED_LOCALES } from '@termin/domain';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { formatDate, formatList, formatTime, weekdayName } from './format.js';

describe('formatDate', () => {
  it.each([
    ['en', 'Thursday, November 26'],
    ['de', 'Donnerstag, 26. November'],
    ['uk', 'четвер, 26 листопада'],
    ['pl', 'czwartek, 26 listopada'],
    ['it', 'giovedì 26 novembre'],
    ['fr', 'jeudi 26 novembre'],
    ['es', 'jueves, 26 de noviembre'],
  ] as const)('%s → %s', (locale, expected) => {
    // Normalise ICU-version differences in separators (comma, NBSP).
    const norm = (s: string) => s.replace(/[\s\u00a0\u202f]+/g, ' ').replace(',', '');
    expect(norm(formatDate('2026-11-26', locale))).toBe(norm(expected));
  });

  it('rejects malformed and impossible dates', () => {
    expect(() => formatDate('26.11.2026', 'en')).toThrow(RangeError);
    expect(() => formatDate('2026-02-30', 'en')).toThrow(RangeError);
  });

  it('never shifts the calendar day, in any locale or season', () => {
    fc.assert(
      fc.property(
        fc.date({ min: new Date('2024-01-01'), max: new Date('2030-12-31'), noInvalidDate: true }),
        fc.constantFrom(...SUPPORTED_LOCALES),
        (d, locale) => {
          const iso = d.toISOString().slice(0, 10);
          expect(formatDate(iso, locale)).toContain(String(Number(iso.slice(8))));
        },
      ),
    );
  });
});

describe('weekdayName', () => {
  it('maps ISO weekdays correctly', () => {
    expect(weekdayName(1, 'en')).toBe('Monday');
    expect(weekdayName(3, 'de')).toBe('Mittwoch');
    expect(weekdayName(3, 'uk')).toBe('середа');
    expect(weekdayName(7, 'pl')).toBe('niedziela');
  });
});

describe('formatTime / formatList', () => {
  it('keeps 24h times verbatim and validates them', () => {
    expect(formatTime('15:00')).toBe('15:00');
    expect(() => formatTime('3pm')).toThrow(RangeError);
  });

  it('joins lists per locale', () => {
    expect(formatList(['Monday', 'Wednesday'], 'en')).toBe('Monday and Wednesday');
    expect(formatList(['Montag', 'Mittwoch'], 'de')).toBe('Montag und Mittwoch');
    expect(formatList(['понеділок', 'середа'], 'uk')).toBe('понеділок і середа');
  });
});
