# ADR 0002: Multilingual user side via a German pivot

- Status: accepted
- Date: 2026-12-21

## Context

The user may not speak German. That is often why they need the agent in the first place. The demo supports seven user languages: German, English, Spanish, French, Italian, Polish and Ukrainian. The call to the practice stays German.

Machine translation is fluent, but it is not reliable for facts. "After 3 pm" can turn into "nachmittags". A date can move by a day. A name can be "corrected". In this product a changed fact means a wrong booking.

## Decisions

### 1. The language choice is the first step

A session starts at `choosing_language` (`packages/conversation`, `sessionMachine`). The picker shows every language in its own name. Every text after that is in the chosen language.

### 2. One German agent, with a translation layer on each side

```
user text ─► translate(user→de) ─► intake agent (German) ─► translate(de→user) ─► user
```

There is one agent prompt and one eval target, and it reasons in German, the language of the call. Adding a language means adding a catalog entry plus eval cases, not a new agent. The cost is two extra model calls per turn. Translation runs at low effort, and each step's latency is reported.

German users skip translation entirely.

### 3. Facts never pass through machine translation

- **Inbound:** numbers, times, dates, emails and given terms (names) are replaced by markers (`⟦1⟧`) before translation and restored afterwards (`packages/translate`). If the translator drops, duplicates or invents a marker, the turn is rejected and the user is asked to rephrase. A broken translation is never repaired by guessing. Property tests check that no digit reaches the translator and that any dropped marker is detected.
- **Outbound:** the confirmation the user checks before the call is rendered from the parsed data (`renderConfirmation`, `packages/i18n`). It uses hand-written catalog templates, and dates and lists go through `Intl` (CLDR). What the user reads is exactly what the agent will act on.
- **Model-written text** (clarifying questions, the meaning of the visit reason, unsupported wishes) is translated, and it is labelled as such wherever it carries meaning. If its translation is rejected, a fixed catalog question replaces it.

### 4. The LLM extracts; code computes

The intake agent fills a draft with relative expressions only (`next_week`, `in_weeks: 2`, `"15:00"`). `resolveDraft` does all date arithmetic with `time-de`. It starts "this week" today, caps the range at a 180-day horizon, and turns anything invalid into a question for the user instead of a guess. Wishes the schema cannot express are kept as quotes (`unsupported`), flagged when they are not verbatim, and never dropped.

### 5. Confirmation is an explicit action

Free text sent while the user is confirming is always treated as a correction. "Yes" is never inferred from a translation.

### 6. The visit reason is confirmed in German

The agent may speak only `visit.detailDe`: the German rendering the user saw on the confirmation screen, together with a back-translation. This resolves the open item from M1 that the agent must never translate health details live.

## Consequences

- Every catalog text exists in all seven languages. A missing entry is a compile error. A native speaker should review the catalog before a public demo.
- The evals gate on facts preserved (100%) and dropped wishes (0), and report accuracy per language (`evals/`).
- Voice on the user side (STT/TTS) plugs in at the `voice` interfaces. Choosing a vendor adds a paid service and needs sign-off.
