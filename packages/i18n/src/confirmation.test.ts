import { SUPPORTED_LOCALES, type Constraints, type Visit } from '@termin/domain';
import { describe, expect, it } from 'vitest';
import { renderConfirmation } from './confirmation.js';
import { formatDate, weekdayName } from './format.js';

const constraints: Constraints = {
  dateRange: { from: '2026-11-23', to: '2026-11-29' },
  earliestStart: '15:00',
  excludedWeekdays: [3],
  excludedDates: [],
};
const visit: Visit = {
  kind: 'acute',
  detail: 'кашель вже тиждень',
  detailDe: 'Husten seit einer Woche',
  shareDetail: true,
  newPatient: false,
};

describe('renderConfirmation', () => {
  it('renders the README example in Ukrainian', () => {
    expect(
      renderConfirmation(
        {
          constraints,
          visit,
          detailMeaning: 'кашель протягом тижня',
          unsupported: ['не в п’ятницю після обіду'],
        },
        'uk',
      ),
    ).toEqual([
      'Будь ласка, перевірте перед дзвінком:',
      `Дати: ${formatDate('2026-11-23', 'uk')} – ${formatDate('2026-11-29', 'uk')}`,
      'Початок не раніше ніж о 15:00',
      'Виключені дні тижня: середа',
      'Прийом: гостра проблема',
      'Ви вже лікувалися в цій практиці',
      'Німецькою я скажу: «Husten seit einer Woche»',
      '(означає: кашель протягом тижня)',
      'Ці побажання я поки не можу врахувати: “не в п’ятницю після обіду”',
      'Усе правильно? Телефонувати?',
    ]);
  });

  it('says the detail will not be shared when the user did not opt in', () => {
    const lines = renderConfirmation(
      { constraints, visit: { ...visit, shareDetail: false }, unsupported: [] },
      'en',
    );
    expect(lines).toContain("I won't mention details of your health problem on the phone.");
    expect(lines.join('\n')).not.toContain('Husten');
  });

  it('uses a single date line when the range is one day', () => {
    const one = { ...constraints, dateRange: { from: '2026-11-24', to: '2026-11-24' } };
    expect(renderConfirmation({ constraints: one, visit, unsupported: [] }, 'de')[1]).toBe(
      `Datum: ${formatDate('2026-11-24', 'de')}`,
    );
  });

  it.each(SUPPORTED_LOCALES)('%s: every confirmed fact appears verbatim', (locale) => {
    const c: Constraints = {
      dateRange: { from: '2026-12-01', to: '2026-12-11' },
      earliestStart: '08:30',
      latestStart: '17:45',
      excludedWeekdays: [5, 1],
      excludedDates: ['2026-12-08'],
    };
    const text = renderConfirmation(
      { constraints: c, visit, unsupported: ['X-WISH'] },
      locale,
    ).join('\n');
    for (const fact of [
      formatDate('2026-12-01', locale),
      formatDate('2026-12-11', locale),
      formatDate('2026-12-08', locale),
      '08:30',
      '17:45',
      weekdayName(1, locale),
      weekdayName(5, locale),
      'Husten seit einer Woche',
      'X-WISH',
    ]) {
      expect(text, fact).toContain(fact);
    }
  });
});
