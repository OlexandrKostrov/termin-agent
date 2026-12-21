import { mkdir, writeFile } from 'node:fs/promises';
import { AnthropicLlm, CassetteLlm, type CassetteMode } from '@termin/llm';
import { CASES } from './cases.js';
import { runCase, summarize, toMarkdown, type CaseResult } from './run.js';

const mode = (process.argv.find((a) => a.startsWith('--llm='))?.slice(6) ??
  'replay') as CassetteMode;
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
const dir = new URL('../cassettes', import.meta.url).pathname;
const llm =
  mode === 'replay'
    ? new CassetteLlm({ dir, mode })
    : new CassetteLlm({ dir, mode, inner: new AnthropicLlm({ taskEffort: { translate: 'low' } }) });

const cases = CASES.filter((c) => only === undefined || c.id.startsWith(only));
const results: CaseResult[] = [];
const CONCURRENCY = 4;
for (let i = 0; i < cases.length; i += CONCURRENCY) {
  results.push(...(await Promise.all(cases.slice(i, i + CONCURRENCY).map((c) => runCase(llm, c)))));
  process.stdout.write(`${String(results.length)}/${String(cases.length)}\n`);
}

const summary = summarize(results);
const report = toMarkdown(summary, results);
await mkdir(new URL('../results', import.meta.url), { recursive: true });
await writeFile(
  new URL('../results/latest.json', import.meta.url),
  `${JSON.stringify({ summary, results }, null, 2)}\n`,
);
await writeFile(new URL('../results/latest.md', import.meta.url), `${report}\n`);
process.stdout.write(`${report}\n`);
if (!summary.gates.factsPreserved || !summary.gates.noDroppedWishes) process.exitCode = 1;
