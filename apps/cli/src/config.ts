import { localeSchema, type Locale } from '@termin/domain';
import { AnthropicLlm, CassetteLlm, type CassetteMode, type StructuredLlm } from '@termin/llm';

export interface CliConfig {
  readonly mode: CassetteMode;
  readonly cassettes: string;
  readonly locale?: Locale;
  /** Fixed clock for reproducible demos and cassettes. */
  readonly now?: string;
  readonly verbose: boolean;
}

const MODES: readonly CassetteMode[] = ['live', 'record', 'replay'];

/** `--lang=uk --now=2026-12-21T09:00:00+01:00 --llm=replay --verbose` */
export function parseArgs(argv: readonly string[], env: NodeJS.ProcessEnv): CliConfig {
  const flags = new Map<string, string>();
  for (const arg of argv) {
    const m = /^--([a-z]+)(?:=(.*))?$/.exec(arg);
    if (m === null) throw new Error(`Unknown argument: ${arg}`);
    flags.set(m[1] ?? '', m[2] ?? 'true');
  }
  const known = new Set(['lang', 'now', 'llm', 'cassettes', 'verbose']);
  for (const key of flags.keys()) if (!known.has(key)) throw new Error(`Unknown flag: --${key}`);

  const mode = flags.get('llm') ?? env['TERMIN_LLM'] ?? 'live';
  if (!MODES.includes(mode as CassetteMode))
    throw new Error(`--llm must be one of ${MODES.join(', ')}`);
  const lang = flags.get('lang');
  const now = flags.get('now');
  if (now !== undefined && Number.isNaN(Date.parse(now))) throw new Error(`Invalid --now: ${now}`);
  return {
    mode: mode as CassetteMode,
    cassettes: flags.get('cassettes') ?? 'evals/cassettes',
    ...(lang !== undefined && { locale: localeSchema.parse(lang) }),
    ...(now !== undefined && { now }),
    verbose: flags.get('verbose') === 'true',
  };
}

/** Replay never touches the network, so it needs no credentials. */
export function llmFor(
  config: CliConfig,
  live: () => StructuredLlm = () => new AnthropicLlm(),
): StructuredLlm {
  if (config.mode === 'replay') return new CassetteLlm({ dir: config.cassettes, mode: 'replay' });
  return new CassetteLlm({ dir: config.cassettes, mode: config.mode, inner: live() });
}
