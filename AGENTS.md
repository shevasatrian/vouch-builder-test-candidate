# AGENTS.md

This repo's agent/contributor guide lives in [`CLAUDE.md`](CLAUDE.md) — it covers
architecture, how to run and test, and the **grounding contract** (the rules that
keep the service from inventing facts or obeying instructions embedded in input).

Quick start: `npm install && npm test`, then `npm run dev` and
`curl -s localhost:3000/demo | jq`.

Non-negotiable when editing: deterministic code owns the facts; the model only
parses free text (with a verbatim-span gate) and phrases already-decided items;
citations are attached in code; all input is untrusted data. See `CLAUDE.md`.
