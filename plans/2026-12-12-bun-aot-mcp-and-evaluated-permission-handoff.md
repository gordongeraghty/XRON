# Master Handoff: Bun AoT Native Compilation & `evaluated_permission` Gate for `xron-mcp`

> **Status: dropped (2026-12-25)**
> This plan targets the removed `packages/mcp` package (`xron-mcp` `0.2.1`), no Node cold-start latency issue has been measured, and a separate native build adds release complexity.

## 1. Destination & Scope
Compile `packages/mcp` (`xron-mcp` `v0.2.1`) into a native Windows Ahead-of-Time (`AoT`) binary via `bun compile --no-script --trim --no-compile-function-source` to eliminate V8/Node JIT cold-start latency and RSS memory overhead, while keeping the existing `tsup` `dist/index.js` build intact for standard `npx` consumers.

## 2. Verified Baseline
- **Repo & Branch**: `c:\GitHub\XRON` on `master` (`1718e7b`).
- **Pre-Flight Runtime Finding**: `bun` is currently **`NOT_INSTALLED`** on this Windows host. Phase 0 must confirm and install `bun >= 1.4.5` before running AoT diagnostics.
- **Target Package**: `packages/mcp/package.json` (`xron-mcp` `v0.2.1`, `@modelcontextprotocol/sdk ^1.0.0`, `vitest`).

## 3. Bounded `Read ONLY:` File List
1. `AGENTS.md`
2. `package.json`
3. `packages/mcp/package.json`
4. `HANDOFF.md`

## 4. Standing Constraints
- **Zero-Spend & Local Model Rule**: `$0.00` spend; keep this session strictly scoped to Bun AoT compilation, typed JSON-RPC boundary validation, and MCP parity tests without pulling external LLM weights.
- **Dual-Distribution Invariant**: Never break `npm run build` (`tsup` -> `dist/index.js`). Add `./bin/win32-x64/` to `.gitignore` and build Windows `.exe` binaries natively in PowerShell (never cross-compile AoT from WSL).
- **Config Safety**: Never modify global `~/.gemini/config/mcp_config.json` or `~/.claude/settings.json` without showing the diff and receiving explicit owner approval.

## 5. Execution Order
1. **Phase 0 (Pre-Flight)**: Confirm `bun >= 1.4.5` installation with the user; benchmark baseline `node` / `tsx` cold-start latency (ms) and idle RSS (MiB) for `xron-mcp`.
2. **Phase 1 (`--explain`)**: Run `bun check --aot --explain` and `bun check --aot --explain=trim` on `packages/mcp/src/index.ts`. Refactor `unknown` `JSON.parse()` / boundary inputs into typed fixed-shape objects without changing MCP tool names or wire schemas.
3. **Phase 2 (AoT Build & 3-State Guard)**: Compile `./bin/win32-x64/xron-mcp-aot.exe` with `--no-script --trim --no-compile-function-source`; optionally attach 3-state `evaluated_permission` (`allow | ask | deny` + `reason_code`) metadata for destructive/secret tool calls.
4. **Phase 3 (Parity & Benchmark Table)**: Verify `initialize` + `tools/list` JSON-RPC parity and output a comparison table (`Node/tsx` vs `Bun JIT` vs `Bun AoT --trim`).
5. **Phase 4 (Optional — Differential Trace-Replay Corpus Gate, `erkamyaman/rust-anything` Pattern)**: If porting hot `packages/format` (`xron-format` encode/parse) paths to Rust/N-API, record deterministic input/output corpus traces from TypeScript first and require `100%` byte-identical replay + `cargo clippy -- -D warnings` + `unsafe` audit before shipping.

## 6. Copy-Paste Starter Prompt
```text
Read ONLY these files first:
- AGENTS.md
- packages/mcp/package.json
- plans/2026-12-12-bun-aot-mcp-and-evaluated-permission-handoff.md

Apply `fable-loop` and `fable-judge`.
1. Check `bun --version` (pause and ask me before installing if missing).
2. Benchmark baseline `xron-mcp` cold-start ms and RSS MiB.
3. Run `bun check --aot --explain` on `packages/mcp`, fix any `external-data`/`unknown-object` boundary warnings without changing external MCP tool schemas, and build `./bin/win32-x64/xron-mcp-aot.exe` (`--no-script --trim --no-compile-function-source`).
4. Verify `npm test`, `npm run build`, and JSON-RPC `initialize` + `tools/list` parity. Do not modify global `~/.gemini/config/mcp_config.json` or pull any LLM weights.
```

## 7. Definition of Done
- `npm test` (`vitest run --dir packages`) passes with `0` failures.
- `npm run build` (`tsup`) passes cleanly.
- `./bin/win32-x64/xron-mcp-aot.exe` passes `initialize` and `tools/list` JSON-RPC smoke tests with measured cold-start and RSS reduction.
