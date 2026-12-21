import { SUPPORTED_LOCALES } from '@termin/domain';
import { describe, expect, it } from 'vitest';
import { CATALOG, type Messages } from './catalog.js';

/** Flattens a catalog into key → rendered text, calling templates with a marker. */
function flatten(m: unknown, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(m as Record<string, unknown>)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'string') out[key] = v;
    else if (typeof v === 'function')
      out[key] = (v as (a: string, b: string) => string)('⟦X⟧', '⟦Y⟧');
    else Object.assign(out, flatten(v, key));
  }
  return out;
}

const flat = Object.fromEntries(SUPPORTED_LOCALES.map((l) => [l, flatten(CATALOG[l])])) as Record<
  string,
  Record<string, string>
>;
const keys = Object.keys(flat['en']!);

describe('catalog', () => {
  it('covers every supported locale', () => {
    expect(Object.keys(CATALOG).sort()).toEqual([...SUPPORTED_LOCALES].sort());
  });

  it.each(SUPPORTED_LOCALES)('%s has exactly the same keys as en, all non-empty', (locale) => {
    expect(Object.keys(flat[locale]!).sort()).toEqual([...keys].sort());
    for (const k of keys) expect(flat[locale]![k]!.trim().length, k).toBeGreaterThan(0);
  });

  it.each(SUPPORTED_LOCALES.filter((l) => l !== 'en'))(
    '%s is actually translated (no text copied from en)',
    (locale) => {
      // Genuine cognates that are spelled the same in both languages.
      const sameWord = new Set(['fr:visitKinds.vaccination']);
      const copied = keys.filter(
        (k) => flat[locale]![k] === flat['en']![k] && !sameWord.has(`${locale}:${k}`),
      );
      expect(copied).toEqual([]);
    },
  );

  it.each(SUPPORTED_LOCALES)('%s templates keep every placeholder they are given', (locale) => {
    const m: Messages = CATALOG[locale];
    expect(m.confirm.dateRange('⟦A⟧', '⟦B⟧')).toMatch(/⟦A⟧.*⟦B⟧/);
    for (const [k, f] of Object.entries(m.confirm)) {
      if (typeof f === 'function') expect((f as (a: string) => string)('⟦A⟧'), k).toContain('⟦A⟧');
    }
    for (const [code, f] of Object.entries(m.violations)) {
      if (code !== 'INVALID_SLOT' && code !== 'IN_PAST') expect(f('⟦A⟧'), code).toContain('⟦A⟧');
    }
  });

  it.each(SUPPORTED_LOCALES)('%s greeting discloses that this is an AI', (locale) => {
    expect(CATALOG[locale].greeting).toMatch(/\b(AI|KI|IA)\b|штучним інтелектом/u);
  });
});
