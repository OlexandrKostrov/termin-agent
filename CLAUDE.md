# CLAUDE.md

Guidance for Claude Code (and humans) working in this repo. Keep it current: update **Milestone status** in every milestone PR.

## Product

termin-agent is an AI agent that phones a medical practice (Arztpraxis) on a user's behalf and books an appointment (Termin). The session starts with a language choice: de, en, es, fr, it, pl, uk. The user talks in that language. Every turn goes through a German pivot (user language → German → German intake agent → user language). The call to the practice is always German. The agent returns a structured result plus the transcript.

This is a portfolio project for AI/Product Engineer roles. Optimise for clarity, correctness and engineering judgement over feature count. Reviewers read the code, the README and the evals.

MVP: one call type (outbound booking). The agent must handle these branches: slot accepted; no slot in window (counter-offer or give up gracefully); "call back later"; voicemail (hang up, leave no message); requests to repeat or spell name, birth date or insurance (gesetzlich/privat); refusal or dropped call.

## Hard rules (non-negotiable, enforced in code, tested)

1. **Never accept a slot outside the user's constraints.** Every accept goes through `checkSlot` (`packages/policy`).
2. **Never invent personal data.** Spoken personal data comes only from `guardField` (`packages/policy`). If a field is missing, say so; never guess.
3. **The first sentence is the AI disclosure** naming the principal (EU AI Act Art. 50): `disclosureSentence`. It is a fixed template and is never LLM-generated.
4. **No calls to third parties in the MVP.** Outbound numbers must pass `checkOutboundNumber` against the env allow-list (the simulated practice plus the author's own numbers).
5. **Ask the user before** adding any paid service (Deepgram, ElevenLabs, Twilio, …) or anything that places a real call.
6. Health data minimisation: share the visit reason only at the level the user allowed (`visit.shareDetail`). The only form that may be spoken is `visit.detailDe`, the German rendering the user confirmed.
7. **Facts never pass through machine translation.** Translate with `translate` (`packages/translate`): it masks numbers, times, dates, emails and names and rejects any translation that loses one. Show the user anything they must check (the confirmation, booked slots) via `@termin/i18n` templates rendered from data, never via translation.
8. **The LLM extracts; code computes.** LLM output holds relative expressions and raw strings. Dates and constraints are computed deterministically (`resolveDraft`). Unclear → ask; never guess. Wishes the schema can't express go into `unsupported` and are never dropped.

## Commands

```bash
pnpm install
pnpm check            # format:check + lint + typecheck + test (what CI runs)
pnpm test             # vitest, all packages
pnpm test:coverage
pnpm lint
pnpm typecheck        # tsc --noEmit in every package
pnpm format           # prettier --write
pnpm --filter @termin/time-de test   # single package
pnpm eval             # intake evals, replaying cassettes (no API calls)
pnpm eval -- --llm=record            # re-record cassettes: PAID API calls, ask first
pnpm demo             # CLI: language picker, then chat (live LLM)
```

## Layout

- `packages/domain`: zod schemas (single source of truth for types), request + call state machines, `AppError` contract.
- `packages/time-de`: Europe/Berlin date resolution, German public holidays, German number words, `speakTime`/`speakDate`/`parseGermanTime`, spelling alphabets.
- `packages/policy`: pure guards: `checkSlot`, `guardField`, `disclosureSentence`, `checkOutboundNumber`.
- `packages/i18n`: the typed catalog of fixed user-facing texts for 7 locales (a missing entry is a compile error), `Intl` formatting, `renderConfirmation`.
- `packages/llm`: the `StructuredLlm` interface, `AnthropicLlm` (structured outputs, per-task effort, cached system prompt, refusal fallbacks), `CassetteLlm` (record/replay keyed by prompt + messages + schema), `ScriptedLlm` for tests.
- `packages/translate`: placeholder protection (`protect`/`checkMarkers`/`restore`) and `translate`.
- `packages/intake`: German intake agent (`runIntake`), `draftSchema`, deterministic `resolveDraft`.
- `packages/conversation`: `sessionMachine` (choosing_language → intake ⇄ confirming → submitted | cancelled) and `Session` (the German-pivot orchestrator).
- `packages/voice`: STT/TTS interfaces and `TextPassthrough`. No vendor yet (rule 5).
- `apps/cli`: demo CLI. `evals/`: 35 intake cases (5 scenarios × 7 locales), cassettes in `evals/cassettes`.
- `docs/adr/`: architecture decisions. Add an ADR for any decision a reviewer might question.

Planned (not yet present): `packages/agent` (the call agent), `packages/practice-sim`, `packages/db` (PostgreSQL + Drizzle, docker-compose), `apps/api` (Fastify: `POST /requests` with `Idempotency-Key`, `GET /requests/:id`). OpenAI adapter in M7.

## Conventions

- TypeScript strict + `exactOptionalPropertyTypes` + `noUncheckedIndexedAccess`; ESM (`NodeNext`), so relative imports end in `.js`.
- Internal packages export `./src/index.ts` directly; there is no build step between packages (ADR 0001).
- Types are inferred from zod schemas (`z.infer`); don't hand-write duplicates.
- Pure functions in the domain/policy layers: no I/O, no `Date.now()`. Inject `now`.
- All times are evaluated in `Europe/Berlin` with Luxon. Slots are ISO-8601 with an offset.
- Errors: throw `DomainError` with a stable `code`. The API maps errors to `{ code, message, details }`.
- Tests sit next to the code (`*.test.ts`). Use fast-check for invariants, and give each hard rule a property test.
- New user-facing text goes into the catalog for all 7 locales, written by hand. Never translate fixed texts at runtime.
- LLM output schemas are plain data shapes (nullable, no refinements): they become JSON Schema. Validate and compute after the call.
- Unit tests use `ScriptedLlm`; CI never calls an API. Recording cassettes costs money: ask first.
- Small, focused commits. One PR per milestone with green CI (format, lint, typecheck, tests).
- Develop on the session branch you were given; never push to `main`.

## Milestone status

- [x] M0: scaffold, tooling, CI, docs
- [x] M1: domain schemas, request + call state machines, `time-de`, `policy`
- [x] M2: language choice, German-pivot intake conversation (text), confirmation, evals (cassettes pending a recording run)
- [ ] M3: user-side voice (STT/TTS in the user's language): propose vendors and costs, ask before adding
- [ ] M4: text-mode call agent vs. scripted practice, all MVP branches
- [ ] M5: LLM receptionist simulator, call eval harness, `EVALS.md` with hard-rule gates
- [ ] M6: telephony, API, PostgreSQL via Drizzle
- [ ] M7: polish, OpenAI adapter + side-by-side evals, demo recording

## Open items carried into M3+

- `parseGermanTime` flags 12-hour colloquial times as `ambiguous`. The call agent (M4) must read back the slot in 24-hour form in the `confirming` phase before accepting.
- Holidays that apply only in parts of a state (Fronleichnam in parts of SN/TH, Mariä Himmelfahrt in BY) are not modelled; the practice's answer wins.
- Retries after `callback` create a new request linked to the old one (the request machine's terminals stay terminal).
- The booked-slot result shown to the user must be rendered via `@termin/i18n` (add templates); the per-locale `violations` texts already exist.
- Catalog translations were written without native-speaker review; get one before a public demo.
- `ConfirmedIntake` has no patient profile yet: collecting name, birth date and insurance (and protecting the name in translation via `protectTerms`) comes with the call agent.
