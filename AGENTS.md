# Project: xron-workspace
## Tech Stack: Node/JS

## Agent Rules
- **Maintain Documentation**: Preserve existing comments and docstrings.
- **Session Start**: Check `HANDOFF.md` at the project root; if its `STATUS` is `approved`, execute it and run `npm test` before marking `review`.
- **Testing & Build**: Verify changes with `npm test` (`vitest run tests`) and `npm run build`. Preserve the lossless round-trip invariant (`XRON.parse(XRON.stringify(x))` deep-equals `x`).
- **Boundaries**: Avoid modifying configuration files unless explicitly requested. Default branch is `master`.

## Project Context
This repository is part of the marketing operations and ad-tech automation stack managed by Gordon Geraghty.

## Code Intelligence (GitNexus & Graphify)

- **GitNexus (`.gitnexus/`, `node .gitnexus/run.cjs`)**: Run `impact` before editing shared functions/classes/methods, and `detect_changes` (`--scope compare --base-ref master --repo .`) before committing. Treat `risk: UNKNOWN` or `partial: true` as unresolved — confirm with text search and `graphify`. Never rename symbols with find-and-replace or commit `.gitnexus/`.
- **Graphify (`graphify-out/`)**: Compare `graphify-out/GRAPH_REPORT.md` with `git rev-parse HEAD`; run `graphify update .` if stale, and `graphify query "<concept>" --budget 2000` for architecture orientation. Never commit `graphify-out/`.

## AgentOpt & Tier-1 Hub Governance (`fable-method` v1.5.0)

- **4-Store Brain Split**: Keep `AGENTS.md < 150` lines, `CLAUDE.md` strictly `@AGENTS.md`, and `.wolf/memory.md` / `token-ledger.json` gitignored.
- **Dual-IDE Hub & Hooks**: Shared skills (`fable-method`, `fable-loop`, `fable-judge`, `agentopt-governance`) and `exit 0` JSON hooks (`pre_tool_guard.mjs`, `stop_hygiene_gate.mjs`) resolve from `C:/GitHub/fable-method` via `.agents/skills.json` and `.agents/hooks.json` (`studies/*/sandbox/` auto-exits `0`).
- **MCP & Playbook Discipline**: Cap active MCP tools `< 30` using `defer_loading: true`, and validate playbooks through the 5 deterministic `Resource2Skill` (`A_D`) gates.

## Agent skills

### Issue tracker

GitHub Issues on `gordongeraghty/XRON` via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five-state triage vocabulary (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout (`GLOSSARY.md` at repo root and `docs/adr/`). See `docs/agents/domain.md`.
