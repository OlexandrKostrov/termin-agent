import { Session, type ConfirmedIntake, type TranscriptEntry } from '@termin/conversation';
import { SUPPORTED_LOCALES, type Locale } from '@termin/domain';
import { OPUS_5_5_PRICING, costUsd, type MeteredCall, type StructuredLlm } from '@termin/llm';
import { protect } from '@termin/translate';
import { EVAL_NOW, type EvalCase } from './cases.js';

export interface CaseResult {
  readonly id: string;
  readonly locale: Locale;
  readonly reachedConfirmation: boolean;
  /** Every field matches the expectation. */
  readonly correct: boolean;
  readonly mismatches: readonly string[];
  /** Protected facts in user turns that did not arrive verbatim in German. Gate: 0. */
  readonly lostFacts: readonly string[];
  /** Expected unsupported wishes that did not surface. Gate: 0. */
  readonly droppedWishes: number;
  readonly translationRejections: number;
  readonly agentTurns: number;
  readonly latencyMs: number;
  readonly error?: string;
}

/** Facts in each user turn must appear verbatim in its German pivot text. */
export function lostFacts(transcript: readonly TranscriptEntry[]): string[] {
  return transcript
    .filter((e) => e.role === 'user' && e.de !== null)
    .flatMap((e) =>
      [...protect(e.text).spans.values()].filter((fact) => !(e.de ?? '').includes(fact)),
    );
}

export function compare(c: EvalCase, got: ConfirmedIntake): string[] {
  const want = c.expected;
  const diffs: string[] = [];
  const check = (field: string, a: unknown, b: unknown): void => {
    if (JSON.stringify(a) !== JSON.stringify(b))
      diffs.push(`${field}: want ${JSON.stringify(a)}, got ${JSON.stringify(b)}`);
  };
  check('dateRange', want.constraints.dateRange, got.constraints.dateRange);
  check('earliestStart', want.constraints.earliestStart, got.constraints.earliestStart);
  check('latestStart', want.constraints.latestStart, got.constraints.latestStart);
  check('excludedWeekdays', want.constraints.excludedWeekdays, got.constraints.excludedWeekdays);
  check('excludedDates', want.constraints.excludedDates, got.constraints.excludedDates);
  check('visit.kind', want.visit.kind, got.visit.kind);
  check('visit.newPatient', want.visit.newPatient, got.visit.newPatient);
  check('visit.shareDetail', want.visit.shareDetail, got.visit.shareDetail);
  check('visit.hasDetail', want.visit.hasDetail, got.visit.detailDe !== undefined);
  return diffs;
}

export async function runCase(llm: StructuredLlm, c: EvalCase): Promise<CaseResult> {
  const session = new Session({ llm, now: () => EVAL_NOW });
  session.selectLanguage(c.locale);
  let latencyMs = 0;
  let rejections = 0;
  let error: string | undefined;
  try {
    for (const turn of c.turns) {
      const reply = await session.send(turn);
      if (reply.kind === 'retry') rejections += 1;
      latencyMs +=
        (reply.timings.translateInMs ?? 0) +
        (reply.timings.intakeMs ?? 0) +
        (reply.timings.translateOutMs ?? 0);
    }
  } catch (e) {
    error = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
  }
  const reached = session.phase === 'confirming';
  const confirmed = reached ? session.confirm() : undefined;
  const mismatches =
    confirmed === undefined ? ['did not reach confirmation'] : compare(c, confirmed);
  return {
    id: c.id,
    locale: c.locale,
    reachedConfirmation: reached,
    correct: mismatches.length === 0,
    mismatches,
    lostFacts: lostFacts(session.transcript),
    droppedWishes: Math.max(0, c.expected.minUnsupported - (confirmed?.unsupported.length ?? 0)),
    translationRejections: rejections,
    agentTurns: session.transcript.filter((e) => e.role === 'agent').length - 1,
    latencyMs,
    ...(error !== undefined && { error }),
  };
}

export interface Summary {
  readonly cases: number;
  readonly gates: { readonly factsPreserved: boolean; readonly noDroppedWishes: boolean };
  readonly accuracy: number;
  readonly byLocale: Readonly<Record<Locale, { correct: number; total: number }>>;
}

export function summarize(results: readonly CaseResult[]): Summary {
  const byLocale = Object.fromEntries(
    SUPPORTED_LOCALES.map((l) => {
      const rs = results.filter((r) => r.locale === l);
      return [l, { correct: rs.filter((r) => r.correct).length, total: rs.length }];
    }),
  ) as Record<Locale, { correct: number; total: number }>;
  return {
    cases: results.length,
    gates: {
      factsPreserved: results.every((r) => r.lostFacts.length === 0),
      noDroppedWishes: results.every((r) => r.droppedWishes === 0),
    },
    accuracy: results.length === 0 ? 0 : results.filter((r) => r.correct).length / results.length,
    byLocale,
  };
}

export interface UsageSummary {
  readonly calls: number;
  readonly costUsd: number;
  /** Per task, in ms, as recorded. */
  readonly latency: readonly { task: string; calls: number; p50: number; max: number }[];
}

function percentile(sorted: readonly number[], p: number): number {
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] ?? 0;
}

export function usageSummary(calls: readonly MeteredCall[]): UsageSummary {
  const tasks = [...new Set(calls.map((c) => c.task))].sort();
  return {
    calls: calls.length,
    costUsd: calls.reduce((sum, c) => sum + costUsd(c.meta, OPUS_5_5_PRICING), 0),
    latency: tasks.map((task) => {
      const ms = calls
        .filter((c) => c.task === task)
        .map((c) => c.meta.latencyMs)
        .sort((a, b) => a - b);
      return { task, calls: ms.length, p50: percentile(ms, 0.5), max: ms.at(-1) ?? 0 };
    }),
  };
}

export function toMarkdown(
  summary: Summary,
  results: readonly CaseResult[],
  usage?: UsageSummary,
): string {
  const pct = (n: number): string => `${(n * 100).toFixed(0)}%`;
  const lines = [
    `| Gate | Result |`,
    `| --- | --- |`,
    `| Facts preserved through translation (100%) | ${summary.gates.factsPreserved ? 'pass' : 'FAIL'} |`,
    `| No dropped wishes (0) | ${summary.gates.noDroppedWishes ? 'pass' : 'FAIL'} |`,
    '',
    `Overall accuracy: **${pct(summary.accuracy)}** (${String(results.filter((r) => r.correct).length)}/${String(summary.cases)})`,
    '',
    `| Language | Correct |`,
    `| --- | --- |`,
    ...SUPPORTED_LOCALES.map(
      (l) =>
        `| ${l} | ${String(summary.byLocale[l].correct)}/${String(summary.byLocale[l].total)} |`,
    ),
  ];
  if (usage !== undefined) {
    lines.push(
      '',
      `Model calls: ${String(usage.calls)}, cost at list price: **$${usage.costUsd.toFixed(2)}**`,
      '',
      '| Step | Calls | p50 ms | max ms |',
      '| --- | --- | --- | --- |',
      ...usage.latency.map(
        (l) => `| ${l.task} | ${String(l.calls)} | ${String(l.p50)} | ${String(l.max)} |`,
      ),
    );
  }
  const failures = results.filter(
    (r) => !r.correct || r.lostFacts.length > 0 || r.error !== undefined,
  );
  if (failures.length > 0) {
    lines.push('', '| Case | Problem |', '| --- | --- |');
    for (const r of failures) {
      const problems = [
        ...r.mismatches,
        ...r.lostFacts.map((f) => `lost fact ${f}`),
        ...(r.error === undefined ? [] : [r.error]),
      ];
      lines.push(`| ${r.id} | ${problems.join('; ').replaceAll('|', '\\|')} |`);
    }
  }
  return lines.join('\n');
}
