import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { checkMarkers, protect, restore, sanitize } from './placeholders.js';

describe('protect', () => {
  it.each([
    ['GP next week after 15:00, not Wednesday', ['15:00']],
    ['after 3pm or 4 p.m.', ['3pm', '4 p.m.']],
    ['on 26.11.2026 or 2026-11-27', ['26.11.2026', '2026-11-27']],
    ['the 26th of November', ['26th']],
    ['call +49 30 123456 or me@example.com', ['+49 30 123456', 'me@example.com']],
    ['після 15:30, не в середу', ['15:30']],
  ])('masks facts in %j', (text, expected) => {
    expect([...protect(text).spans.values()]).toEqual(expected);
  });

  it('protects literal terms longest first, ignoring case', () => {
    const m = protect('Anna Schmidt-Müller and Anna', ['Anna', 'Anna Schmidt-Müller']);
    expect(m.text).toBe('⟦1⟧ and ⟦2⟧');
    expect(protect('anna', ['Anna']).text).toBe('⟦1⟧');
  });

  it('defuses forged markers in user text', () => {
    expect(sanitize('see ⟦1⟧')).toBe('see [1]');
    expect(protect('see ⟦9⟧').text).toBe('see [⟦1⟧]');
  });
});

describe('checkMarkers / restore', () => {
  const m = protect('after 15:00, not on 26.11');
  it('accepts reordered markers and restores verbatim', () => {
    expect(m.text).toBe('after ⟦1⟧, not on ⟦2⟧');
    const de = 'nicht am ⟦2⟧, nach ⟦1⟧';
    expect(checkMarkers(de, m.spans)).toEqual([]);
    expect(restore(de, m.spans)).toBe('nicht am 26.11, nach 15:00');
  });
  it('reports missing, duplicated and unknown markers', () => {
    expect(checkMarkers('nach ⟦1⟧ ⟦1⟧ ⟦3⟧', m.spans)).toEqual([
      { kind: 'duplicated', marker: '⟦1⟧' },
      { kind: 'missing', marker: '⟦2⟧' },
      { kind: 'unknown', marker: '⟦3⟧' },
    ]);
  });
});

describe('properties', () => {
  const text = fc.string({
    unit: fc.constantFrom(...'ab 1:5.-⟦⟧ pmé@x.'.split('')),
    maxLength: 60,
  });

  it('restore ∘ protect is the identity on sanitized text', () => {
    fc.assert(
      fc.property(text, (t) => {
        const m = protect(t);
        expect(checkMarkers(m.text, m.spans)).toEqual([]);
        expect(restore(m.text, m.spans)).toBe(sanitize(t));
      }),
    );
  });

  it('no digit survives outside a marker, so a translator cannot alter one', () => {
    fc.assert(
      fc.property(text, (t) => {
        expect(protect(t).text.replace(/⟦\d+⟧/gu, '')).not.toMatch(/\d/);
      }),
    );
  });

  it('dropping any marker is always detected', () => {
    fc.assert(
      fc.property(text, fc.nat(), (t, i) => {
        const m = protect(t);
        fc.pre(m.spans.size > 0);
        const marker = [...m.spans.keys()][i % m.spans.size] ?? '';
        expect(checkMarkers(m.text.replace(marker, ''), m.spans)).toContainEqual({
          kind: 'missing',
          marker,
        });
      }),
    );
  });
});
