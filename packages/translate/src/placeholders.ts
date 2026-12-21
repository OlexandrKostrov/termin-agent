/**
 * Placeholder protection. Facts (numbers, times, dates, emails, names) are
 * swapped for opaque markers before machine translation and restored after,
 * so the translator cannot change them. A translation that loses, duplicates
 * or invents a marker is rejected, never repaired.
 */

export interface Masked {
  /** Text with every protected span replaced by a marker like ⟦1⟧. */
  readonly text: string;
  /** Marker → original span, in order of appearance. */
  readonly spans: ReadonlyMap<string, string>;
}

const OPEN = '⟦';
const CLOSE = '⟧';
const MARKER_RE = /⟦(\d+)⟧/gu;

const EMAIL = String.raw`[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.\p{L}{2,}`;
/** Digit runs with inner separators (15:30, 26.11.2026, 2026-11-26, +49 30 1234) and am/pm. */
const NUMBER = String.raw`\+?\d+(?:[:.,/\- ]\d+)*(?:\s?(?:[ap]\.?m\.?)(?![\p{L}]))?(?:st|nd|rd|th)?`;

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Removes marker brackets from user text so it can't forge markers. */
export function sanitize(text: string): string {
  return text.replaceAll(OPEN, '[').replaceAll(CLOSE, ']');
}

/**
 * Masks protected spans. `terms` are extra literals to protect verbatim
 * (e.g. the patient's name), matched longest first, ignoring case (over-protecting is safe).
 */
export function protect(text: string, terms: readonly string[] = []): Masked {
  const literals = [...new Set(terms.map((t) => t.trim()).filter((t) => t.length > 0))]
    .sort((a, b) => b.length - a.length)
    .map(escapeRegExp);
  const alternatives = [...literals, EMAIL, NUMBER];
  const re = new RegExp(alternatives.map((a) => `(?:${a})`).join('|'), 'giu');
  const spans = new Map<string, string>();
  let n = 0;
  const masked = sanitize(text).replace(re, (match) => {
    n += 1;
    const marker = `${OPEN}${String(n)}${CLOSE}`;
    spans.set(marker, match);
    return marker;
  });
  return { text: masked, spans };
}

export type MarkerProblem =
  | { readonly kind: 'missing'; readonly marker: string }
  | { readonly kind: 'duplicated'; readonly marker: string }
  | { readonly kind: 'unknown'; readonly marker: string };

/** Every marker must appear exactly once, and no others. */
export function checkMarkers(
  translated: string,
  spans: ReadonlyMap<string, string>,
): MarkerProblem[] {
  const counts = new Map<string, number>();
  for (const m of translated.matchAll(MARKER_RE)) {
    counts.set(m[0], (counts.get(m[0]) ?? 0) + 1);
  }
  const problems: MarkerProblem[] = [];
  for (const marker of spans.keys()) {
    const c = counts.get(marker) ?? 0;
    if (c === 0) problems.push({ kind: 'missing', marker });
    if (c > 1) problems.push({ kind: 'duplicated', marker });
  }
  for (const marker of counts.keys()) {
    if (!spans.has(marker)) problems.push({ kind: 'unknown', marker });
  }
  return problems;
}

/** Puts the original spans back. Call only after `checkMarkers` returned no problems. */
export function restore(translated: string, spans: ReadonlyMap<string, string>): string {
  return translated.replace(MARKER_RE, (marker) => spans.get(marker) ?? marker);
}
