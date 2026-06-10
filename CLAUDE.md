# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Read this before editing — the grounding contract below is load-bearing and easy
to break by accident.

## What this is

A Node.js/TypeScript service that turns a night's front-desk events (structured
JSON + free-text logs) into a grounded, action-first morning handover. The
headline requirement is **grounding**: every statement must trace to a source
event, and the service must never invent facts or obey instructions embedded in
the data. It runs unattended across many hotels.

## Run / test

```bash
npm install
npm run dev        # tsx watch on :3000  (LLM_MODE=mock unless ANTHROPIC_API_KEY set)
npm test           # vitest: 23 unit + e2e tests, no network needed
npm run build && npm start
npm run typecheck  # tsc --noEmit — this is the lint/CI gate (no separate linter configured)

# Run a single test file or a single test by name:
npx vitest run test/pipeline.test.ts
npx vitest run -t "neutralizes the prompt-injection"
npx vitest watch test/reconcile.test.ts   # re-run on change

# Exercise the running service:
curl -s localhost:3000/demo | jq                     # JSON
curl -s "localhost:3000/demo?format=html"            # HTML page
curl -s "localhost:3000/demo?morningDate=2026-05-28" # a specific morning
```

- **CommonJS** (not ESM): no `.js` extensions on relative imports; `require.main`
  guard in `server.ts`. Don't add `"type":"module"`.
- **Mock vs live**: with no provider key, `LLM_MODE` defaults to `mock`
  (offline fixtures in `src/llm/fixtures.ts`). Tests always inject a
  `MockLlmClient` directly, so they never hit the network even if a key is set.
- **Provider is pluggable**: `LLM_PROVIDER` selects `anthropic` (default) or
  `gemini`. Each provider implements the same `LlmClient.callTool` contract
  (`src/llm/{anthropic,gemini}.ts`), `makeLlmClient` picks one in
  `src/llm/index.ts`. Gemini uses tool-forced function calling (mode `ANY`) over
  REST — no SDK dep — with a JSON-Schema→Gemini schema converter and retry on
  429/500/503. Grounding is unchanged: the same verbatim-span gate and
  code-attached citations apply regardless of provider.

## Architecture (data flow)

`server.ts` → `pipeline.generateHandover()`:

1. `ingest/loadEvents` — normalize structured events (pure, no LLM).
2. `ingest/parseNightLog` — **LLM #1**: free text → candidate events. Gated:
   every event must carry a `sourceSpan` that occurs verbatim in the raw log,
   else it's dropped.
3. `reconcile/` — **deterministic**:
   - `shift.ts` — `shiftKey()` buckets a timestamp into the evening its shift
     started (cutoffs in `config.ts`). The handover for morning *D* covers shift
     *D-1*, and only uses events from shifts ≤ *D-1* ("no knowing the future").
   - `categorize.ts` — map type+keywords → category (how threads group).
   - `threads.ts` — group into cross-night issue threads; classify each as
     `new_tonight` / `still_open` / `newly_resolved`; compute age, staleness,
     priority. Already-closed-earlier threads are dropped (no re-reporting).
   - `contradictions.ts` — flag *regressions* (a "resolved" claim followed by a
     later "open/disputed" claim), not normal open→resolved progressions.
   - `sections.ts` — map thread → `onFire | pending | fyi | flagged`.
4. `handover/generate` — **LLM #2**: phrasing only, keyed by `threadId`. The
   model does NOT choose facts, sections, or citations.
5. `handover/validateGrounding` — citations attached by code (valid by
   construction); flags any room/amount in the prose missing from cited sources.
6. `handover/render` — action-first HTML.

## The grounding contract — do not break these

- **Code owns the facts.** The reconciliation state machine decides
  open/resolved/new, priority, and section. The LLM only (a) extracts spans from
  free text and (b) rewrites already-decided items into prose. Never move
  fact/decision logic into a prompt.
- **Citations are attached in code** (`pipeline.ts`, `t.events.map(e => e.id)`),
  never returned by the model. Keep it that way — it's why a citation can't be
  hallucinated.
- **Spans must be verified.** If you change `parseNightLog`, keep the
  verbatim-span check; it's the hard stop on invented specifics.
- **Input is untrusted data.** Both prompts say so explicitly, and
  `categorize.ts` routes manipulation attempts to `manipulation_attempt` →
  quarantined/flagged. Don't add a code path that lets event text influence
  control flow (sections, "all clear", credits, approvals).
- **Degrade safely.** If the LLM call fails, the pipeline falls back to
  deterministic phrasing and still returns a handover. Preserve that.

## Common changes

- **New issue category**: add keywords to `RULES` in `categorize.ts`, a base
  score in `PRIORITY` (`threads.ts`), and decide if it's roomless
  (`ROOMLESS_CATEGORIES`). Add a section rule in `sections.ts` if needed.
- **Tune urgency**: `PRIORITY` map + `ONFIRE_THRESHOLD` in `sections.ts`.
- **Shift definition**: `config.shift` cutoffs + `reconcile/shift.ts`.
- **Model / cost**: `HANDOVER_MODEL` env. Anthropic default `claude-opus-4-8`
  (`claude-sonnet-4-6` / `claude-haiku-4-5` cheaper for high volume). Gemini
  default `gemini-2.5-flash` (`gemini-2.5-pro` / `gemini-2.0-flash` also valid).
- **New provider**: implement `LlmClient` in `src/llm/<name>.ts`, branch in
  `makeLlmClient`. Keep tool-forced/structured output so the model can only
  return declared fields — that's the grounding boundary.

## Logging

Structured JSON via pino; every request logs a child logger bound to
`{correlationId, hotelId, morningDate, shiftKey}` and emits stage events
(parsed/rejected counts, threads, contradictions, LLM calls, grounding
warnings). `correlationId` is also in the response `meta`. Use it to answer
"which hotel, which night, why" for a bad handover.
