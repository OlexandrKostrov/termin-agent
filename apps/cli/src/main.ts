import { createInterface } from 'node:readline';
import { Session, type AgentReply } from '@termin/conversation';
import { SUPPORTED_LOCALES, type Locale } from '@termin/domain';
import { LlmError } from '@termin/llm';
import { llmFor, parseArgs } from './config.js';

const out = (s = ''): void => {
  process.stdout.write(`${s}\n`);
};

async function main(): Promise<void> {
  const config = parseArgs(process.argv.slice(2), process.env);
  const session = new Session({
    llm: llmFor(config),
    now: () => config.now ?? new Date().toISOString(),
  });
  const rl = createInterface({ input: process.stdin, terminal: false });
  // An iterator buffers lines, so piped input works; end of input ends the session.
  const lines = rl[Symbol.asyncIterator]();
  const ask = async (prompt: string): Promise<string | undefined> => {
    process.stdout.write(prompt);
    const next = await lines.next();
    return next.done === true ? undefined : next.value.trim();
  };

  try {
    let locale: Locale | undefined = config.locale;
    if (locale === undefined) {
      Session.languageOptions().forEach((o, i) => {
        out(`  ${String(i + 1)}) ${o.name.padEnd(12)} ${o.prompt}`);
      });
      while (locale === undefined) {
        const pick = await ask('> ');
        if (pick === undefined) return;
        locale = SUPPORTED_LOCALES[Number(pick) - 1];
      }
    }
    show(session.selectLanguage(locale), config.verbose);

    for (;;) {
      if (session.phase === 'confirming')
        out('\n  /ok = confirm   /cancel = stop   or type a correction');
      const line = await ask('\n> ');
      if (line === undefined) break;
      if (line === '') continue;
      if (line === '/cancel') {
        session.cancel();
        break;
      }
      if (line === '/ok' && session.phase === 'confirming') {
        out(JSON.stringify(session.confirm(), null, 2));
        out(
          '\n(The call to the practice arrives in a later milestone; this is what it will receive.)',
        );
        break;
      }
      try {
        const reply = await session.send(line);
        if (config.verbose) {
          const user = session.transcript.filter((e) => e.role === 'user').at(-1);
          out(`  [de] ${user?.de ?? '(translation rejected)'}`);
        }
        show(reply, config.verbose);
      } catch (error) {
        if (error instanceof LlmError) {
          out(`  ! ${error.kind}: ${error.message}`);
          continue;
        }
        throw error;
      }
    }
  } finally {
    rl.close();
  }
}

function show(reply: AgentReply, verbose: boolean): void {
  out();
  out(reply.text);
  if (verbose && Object.keys(reply.timings).length > 0)
    out(`  [ms] ${JSON.stringify(reply.timings)}`);
}

await main();
