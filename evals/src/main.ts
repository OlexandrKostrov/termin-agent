import { mkdir, writeFile } from 'node:fs/promises';
import { AnthropicLlm, CassetteLlm, MeteredLlm, type CassetteMode } from '@termin/llm';
import { CASES } from './cases.js';
import { runCase, summarize, toMarkdown, usageSummary, type CaseResult } from './run.js';

const flag = (name: string): string | undefined =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);

const mode = (flag('llm') ?? 'replay') as CassetteMode;
const only = flag('only');
/** Stops a recording run once spend passes this many USD (list price). */
const budget = Number(flag('budget') ?? '10');
const dir = new URL('../cassettes', import.meta.url).pathname;
const llm = new MeteredLlm(
  mode === 'replay'
    ? new CassetteLlm({ dir, mode })
    : new CassetteLlm({
        dir,
        mode,
        inner: new AnthropicLlm({ taskEffort: { translate: 'low' } }),
      }),
);

const cases = CASES.filter((c) => only === undefined || c.id.startsWith(only));
const results: CaseResult[] = [];
const CONCURRENCY = 4;
for (let i = 0; i < cases.length; i += CONCURRENCY) {
  const batch = cases.slice(i, i + CONCURRENCY);
  results.push(...(await Promise.all(batch.map((c) => runCase(llm, c)))));
  const spent = usageSummary(llm.calls).costUsd;
  process.stdout.write(`${String(results.length)}/${String(cases.length)}  $${spent.toFixed(2)}\n`);
  if (mode !== 'replay' && spent > budget) {
    process.stdout.write(`Budget of $${String(budget)} exceeded; stopping.\n`);
    process.exitCode = 2;
    break;
  }
}

const summary = summarize(results);
const usage = usageSummary(llm.calls);
const report = toMarkdown(summary, results, usage);
await mkdir(new URL('../results', import.meta.url), { recursive: true });
await writeFile(
  new URL('../results/latest.json', import.meta.url),
  `${JSON.stringify({ summary, results, usage }, null, 2)}\n`,
);
await writeFile(new URL('../results/latest.md', import.meta.url), `${report}\n`);
process.stdout.write(`${report}\n`);
if (!summary.gates.factsPreserved || !summary.gates.noDroppedWishes) process.exitCode = 1;
