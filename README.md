<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/gordongeraghty/XRON/master/docs/assets/readme-cover-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/gordongeraghty/XRON/master/docs/assets/readme-cover-light.svg">
  <img width="100%" alt="XRON: Lossless JSON token compressor and zero-dependency MCP --wrap proxy" src="https://raw.githubusercontent.com/gordongeraghty/XRON/master/docs/assets/readme-cover-light.svg">
</picture>

<div align="center">
  <p>
    <a href="https://www.npmjs.com/package/xron-format"><img src="https://img.shields.io/npm/v/xron-format?color=ea580c&label=xron-format" alt="xron-format npm version"></a>
    <a href="https://github.com/gordongeraghty/XRON/actions/workflows/ci.yml"><img src="https://github.com/gordongeraghty/XRON/actions/workflows/ci.yml/badge.svg?branch=master" alt="CI Test Suite"></a>
    <a href="package.json"><img src="https://img.shields.io/badge/dependencies-0-ea580c.svg" alt="Zero Runtime Dependencies"></a>
    <a href="package.json"><img src="https://img.shields.io/badge/node-%3E%3D20.0.0-ea580c.svg" alt="Node.js 20 or newer"></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-ea580c.svg" alt="MIT License"></a>
    <a href="https://gordongeraghty.github.io/XRON/"><img src="https://img.shields.io/badge/playground-interactive%20o200k__base-ea580c.svg" alt="Interactive Playground"></a>
    <a href="https://glama.ai/mcp/servers/gordongeraghty/XRON"><img src="https://glama.ai/mcp/servers/gordongeraghty/XRON/badges/score.svg" alt="XRON MCP server score on Glama"></a>
  </p>
  <p>
    <strong>Install MCP in:</strong>
    <a href="https://cursor.com/en/install-mcp?name=xron&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsInhyb24tZm9ybWF0QGxhdGVzdCJdfQ=="><img src="https://img.shields.io/badge/Cursor-one--click%20install-ea580c?logo=cursor&logoColor=white" alt="Install in Cursor"></a>
    <a href="https://vscode.dev/redirect/mcp/install?name=xron&config=%7B%22command%22%3A%22npx%22%2C%22args%22%3A%5B%22-y%22%2C%22xron-format%40latest%22%5D%7D"><img src="https://img.shields.io/badge/VS%20Code-one--click%20install-ea580c" alt="Install in VS Code"></a>
    <a href="#30-second-setup"><img src="https://img.shields.io/badge/Claude%20Code-install-ea580c?logo=claude&logoColor=white" alt="Install in Claude Code"></a>
    <a href="#30-second-setup"><img src="https://img.shields.io/badge/Antigravity-install-ea580c" alt="Install in Antigravity"></a>
    <a href="#30-second-setup"><img src="https://img.shields.io/badge/Windsurf-install-ea580c?logo=windsurf&logoColor=white" alt="Install in Windsurf"></a>
    <a href="#30-second-setup"><img src="https://img.shields.io/badge/Codex-install-ea580c" alt="Install in Codex"></a>
    <a href="#30-second-setup"><img src="https://img.shields.io/badge/OpenCode-install-ea580c" alt="Install in OpenCode"></a>
  </p>
</div>

**XRON (Extensible Reduced Object Notation)** is a zero-dependency lossless JSON token compressor and dual-mode `stdio` MCP server (`xron-mcp`) for **Antigravity, Claude Code, Cursor, VS Code, Windsurf, Codex, and OpenCode**. It strips repeated keys, quotes, braces, repeated multi-token strings, and sequential numeric or timestamp columns while preserving 100% lossless `XRON.parse(XRON.stringify(data))` round-trip identity with CRC32 (`@C`) checksums and `@N` row counts to detect damaged text.

## What XRON solves

Database, BigQuery, Postgres, and Ads MCP tools return pretty JSON packed with repeated keys and boilerplate strings. That burns frontier context windows fast and triggers silent `8-10 KiB` host disk-spills or middle-truncation:

- **VS Code Copilot** spills MCP replies above `8,192 B` to a temporary disk file through v1.145. From **v1.146.0+** the cap is `20,480 B` (`largeOutput.maxSizeBytes`, `microsoft/vscode#345700`; `HOST_LIMITS.vscode_copilot_v1146_bytes`). `xron-format` retains the conservative `7,800 B` proxy ceiling (`HOST_LIMITS.vscode_copilot_bytes`). Open bug `microsoft/vscode#352243`: `read_file` silently cuts every line over `2,000` chars with no column paging.
- **OpenAI Codex CLI** middle-cuts `CallToolResult` above `10,000 B` in memory, with no disk spill (`HOST_LIMITS.antigravity_and_codex_bytes = 8,800 B`).
- **Google Antigravity** spills replies above `10,240 B` to disk, forcing an extra file-read turn (default; `CapabilitiesConfig(mcp_max_output_bytes=N)` raises it).
- **GitHub Copilot CLI** (v1.0.9+) spills above `30 KB`. The earlier `10 KiB` middle-cut (`#1732`) is fixed.
- **Claude Code** caps MCP text at `50,000 chars` and `25,000 tokens` (`MAX_MCP_OUTPUT_TOKENS`). A per-tool `_meta["anthropic/maxResultSizeChars"]` raises the text cap (up to `500,000`). `xron_decompress` advertises `200000` (`CLAUDE_MAX_RESULT_SIZE_CHARS`).
- **`mksglu/context-mode`** (v2.2.23+) hardcodes `REPLACE_TRIGGER_BYTES = 4096` (`#1326`, not configurable), and its Claude Code `PostToolUse` matchers include `mcp__.*` (`#1449`). It replaces every third-party MCP reply above `4,096 B`. Scope `PostToolUse` matchers to shell/file/fetch tools so `@S`/`@X` headers are not split from delta rows.

**Dual-tier output targets** (`HOST_LIMITS`): keep replies at or below `9,500 B` (`bare_hosts_safe_bytes`) for bare hosts, `4,000 B` (`context_mode_safe_bytes`) when `context-mode` is active, and wrap lines to under `1,900` chars (`hasLongLineOverLimit()`) so spilled files survive VS Code `read_file`. Limits verified Dec 22, 2026.

### Anchored monotonic-integer delta mode (`@X-10m`, `v0.7.0`+ extension)
For long inline tables, pass `{ level: 3, deltaAnchorInterval: 10, deltaMonotonicIntegersOnly: true }`. This writes a literal anchor row every 10 records. Numeric columns are delta-encoded only when every value is an integer or BigInt and the column never changes direction (repeated values are allowed), so volatile floats stay literal (eligible for `~` repeat markers). Date columns are still delta-encoded and get anchors too.

> **Decode anchored documents with `0.7.0` or later.** Older versions can return wrong dates for anchored date columns without an error. See [FORMAT_SPEC.md, section 2.8.1](FORMAT_SPEC.md#281-anchored-deltas-x-10m-opt-in-v070).

> **Opt-in only.** Monotonic-integer deltas are verified on BPE token count (`o200k_base`). No published study we know of tests anchored deltas for LLM answer accuracy at 100-1,000 rows. Making `@X-10m` the default is `UNVERIFIED_HYPOTHESIS` until trace-replay shows row-900 lookup non-inferiority within `1 pp` of literal XRON on thinking-on and thinking-off models.

> **Lossless is not the same as easy to read.** Lossless means that code can decode XRON back to the same data. It does not show that a model answers as well from XRON as from JSON. In delta columns (`@X`), most values must be added up from earlier rows. Test with your own model. Level 2 writes no delta columns: `level: 2` in the library, `--level 2` in the CLI, `level: "2"` in `xron_compress`. `--wrap` always uses `auto`, which can.

Wrapping any existing `stdio` MCP server in `xron-mcp --wrap` compresses a `33,542 B` (`11,744` `o200k_base` token) 120-row analytics reply down to `4,791 B` (`3,797` tokens: `-85.7%` bytes, `-67.7%` tokens) so it lands inline in a single turn with zero lost fields.

## Start here

| Your situation | Read this | Done when |
| :--- | :--- | :--- |
| Setting up `xron-format` (library, CLI, or MCP) | [Quick start](docs/quick-start.md) | `npx -y xron-format@latest doctor` prints `ok=true \| PASS` |
| Testing `o200k_base` tokens on your own JSON | [Interactive Playground](https://gordongeraghty.github.io/XRON/) | You see live token savings and lossless round-trip verification |
| Generating host config for `--wrap` or standalone MCP | [MCP Config Builder](https://gordongeraghty.github.io/XRON/#/mcp-config) | You copy your host JSON/TOML or CLI command |
| Wrapping BigQuery, Postgres, or Ads MCP servers | [MCP Guide](docs/mcp-guide.md) | `xron-mcp --wrap` keeps tool replies under `8-10 KiB` inline |
| Checking wire grammar, benchmarks, or fuzz records | [FORMAT_SPEC.md](FORMAT_SPEC.md) · [BENCHMARKS.md](BENCHMARKS.md) · [VERIFICATION.md](docs/VERIFICATION.md) | You have measured token counts and the recorded fuzz results, including the failures |
| Debugging small-payload fallback or Windows `npx` wrap | [Troubleshooting](docs/troubleshooting.md) | You know why `auto` chose raw JSON or which flag to pass |

---

## How XRON works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/gordongeraghty/XRON/master/docs/assets/architecture-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/gordongeraghty/XRON/master/docs/assets/architecture-light.svg">
  <img width="100%" alt="How XRON compresses a 33.5 KB JSON MCP reply into 4.79 KB lossless inline XRON under 8-10 KiB IDE limits" src="https://raw.githubusercontent.com/gordongeraghty/XRON/master/docs/assets/architecture-light.svg">
</picture>

---

## 30-second setup

> **Check the npm version first.** This page describes `xron-format` v0.7.1. A release can reach this repository before it reaches npm, so it may not be there yet when you read this. Run `npm view xron-format version` to check. If that prints an older version, the `npm install` and `npx` commands on this page give you that older version. (`0.4.1` and earlier contain only the library: no CLI, MCP server or subpath exports.) To use the version described here, install from source:
>
> ```bash
> git clone https://github.com/gordongeraghty/XRON.git
> cd XRON && npm ci && npm run build
> node dist/bin.js doctor       # use "node <path>/XRON/dist/bin.js" in place of "npx -y xron-format@latest"
> npm install <path>/XRON       # run in your own project, for the library and subpath imports
> ```

### 1. Unified Package (`xron-format` v0.7.1, 0 runtime dependencies)

Everything ships in **one** zero-dependency npm package: core library, CLI, dual-mode MCP server, and framework subpath exports:

```bash
npm install xron-format
```

```typescript
import { XRON } from 'xron-format';
import { XRONOutputParser } from 'xron-format/langchain';
import { XRONDocumentCompressor } from 'xron-format/llamaindex';
import { xronMiddleware } from 'xron-format/vercel';

// 'auto' returns whichever has the lowest estimated token count: a level, or raw JSON
const encoded = XRON.stringify(data, { level: 'auto', minCompressSize: 150 });
const restored = XRON.parse(encoded, { strictValidation: true });
```

Sample `@v3` output structure (with `@C` CRC32 checksum and `@X` delta columns):

```text
@v3
@C 8a1f4c2b
@S A: id, name, dept, joined
@X: 0, 3
@N3 A
1001	Alice	Sales	20260101T000000Z
+1	Bob	~	+86400s
+1	Carol	Engineering	+86400s
```

### 2. MCP Server & Proxy (Built into `xron-format`)

```bash
# 15-second self-test (round-trip, CRC32, small-payload pass-through, path airlock)
npx -y xron-format@latest doctor
```

Add `xron-format` to your MCP host config (Standalone Mode):

```json
{
  "mcpServers": {
    "xron": {
      "command": "npx",
      "args": ["-y", "xron-format@latest"]
    }
  }
}
```

Or wrap any upstream `stdio` MCP server (`--wrap` Proxy Mode):

```json
{
  "mcpServers": {
    "bigquery-compressed": {
      "command": "npx",
      "args": ["-y", "xron-format@latest", "--wrap", "npx", "-y", "@ergut/mcp-bigquery-server"]
    }
  }
}
```

| MCP host | Where to add it |
| :--- | :--- |
| Antigravity | Add to `mcp_config.json`, or install via [plugin.json](plugin.json). |
| Claude Code | Run `claude mcp add xron -- npx -y xron-format@latest`, or `/plugin marketplace add gordongeraghty/XRON`. |
| Cursor / Windsurf | Paste into `~/.cursor/mcp.json` (or `.mcp.json`) or `~/.codeium/windsurf/mcp_config.json`. |
| VS Code | Use the one-click badge above or add to `.vscode/mcp.json`. |
| Codex / OpenCode | See [Quick start](docs/quick-start.md) or generate via [MCP Config Builder](https://gordongeraghty.github.io/XRON/#/mcp-config). |

### 3. CLI (Built into `xron-format`)

```bash
npx -y xron-format@latest compress data.json --level auto --min-size 150 -o data.xron
npx -y xron-format@latest decompress data.xron -o restored.json
npx -y xron-format@latest analyze data.json --exact-tokens
```

---

## Subpath Exports & Binaries (All in `xron-format` v0.7.1)

| Entrypoint | Purpose | Runtime Dependencies |
| :--- | :--- | :--- |
| `xron-format` | Core encoder/decoder + BPE token-aware `auto` | `0` |
| `npx -y xron-format@latest` (`xron-mcp` bin) | Dual-mode MCP server (`xron_compress`, `xron_decompress`, `xron_analyze`) & `--wrap` proxy | `0` |
| `npx -y xron-format@latest compress\|decompress\|analyze` (`xron` bin) | Pipe-friendly CLI | `0` |
| `xron-format/langchain` | LangChain.js output parser & document compressor | `0` (optional `@langchain/core` peer) |
| `xron-format/llamaindex` | LlamaIndex.TS output parser & node postprocessor | `0` |
| `xron-format/vercel` | Vercel AI SDK message/tool compressor | `0` |

### Deliberate constraints

- `xron-mcp` has **zero third-party runtime dependencies** (pure Node.js 20+ `stdio` JSON-RPC 2.0) to eliminate transitive HTTP/Express CVEs.
- `--wrap` skips `isError: true` replies and payloads `< 150 B` without prepending `FORMAT_HINT`, and `xron_compress` / `xron_analyze` restrict `file_path` reads strictly inside `process.cwd()`.
- In `level: 'auto'`, XRON compares each level with raw JSON using a built-in token estimate and returns the lowest. On small or irregular data the real token count can still be higher than JSON.

---

## When XRON Helps vs When Raw JSON Wins

| Payload Shape | Expected `o200k_base` Outcome | Recommendation |
| :--- | :--- | :--- |
| **Wide categorical tables (100+ rows, repeated strings/enums)** | **65% to 80% token reduction** | Use `level: 'auto'` or `3` |
| **Standard business/CRM records (500 rows, mixed types)** | **47% to 65% token reduction** | Use `level: 'auto'` (BPE token-aware) |
| **120-row BigQuery / Ads MCP responses (33 KB pretty JSON)** | **~68% token reduction, -86% bytes** | Wrap upstream server with `xron-mcp --wrap` |
| **Unique UUIDs / high-entropy flat rows** | **~20% token reduction** | Schema header still removes repeated keys |
| **Small configs (`< 150 B`) or non-repeating nested trees** | **Little or no gain (raw JSON often wins)** | `level: 'auto'` returns raw `JSON.stringify` when its estimate is lower |

---

## The 3-Layer Context-Economy Stack

| Layer | Tool | What It Handles |
| :--- | :--- | :--- |
| **1. Structured JSON & Data MCPs** | **`XRON` (`xron-format` / `xron-mcp`)** | Database, BigQuery, Ads, and RAG JSON arrays (`-50%` to `-80%` tokens, 100% lossless) |
| **2. Shell, Build Logs & HTML** | **`rtk` / `fastsh`** | Verbose terminal stdout, test logs, and scraped HTML |
| **3. Local GPU Inference & Critique** | **[`Fusion Bridge`](https://github.com/gordongeraghty/fusion-bridge)** | Multi-file packing and cross-family diff critiques on local `llama-server` / Ollama |

## License

MIT
