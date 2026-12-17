# XRON (Extensible Reduced Object Notation)

[![CI](https://github.com/gordongeraghty/XRON/actions/workflows/ci.yml/badge.svg)](https://github.com/gordongeraghty/XRON/actions/workflows/ci.yml)
[![npm xron-format](https://img.shields.io/npm/v/xron-format?label=xron-format)](https://www.npmjs.com/package/xron-format)
[![npm xron-mcp](https://img.shields.io/npm/v/xron-mcp?label=xron-mcp)](https://www.npmjs.com/package/xron-mcp)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**Zero-dependency lossless JSON token compressor and dual-mode MCP `--wrap` proxy for LLM context windows.**

XRON eliminates repeated JSON keys, quotes, braces, repeated multi-token strings, shared URL/email prefixes, and sequential numeric or timestamp columns while preserving 100% lossless `XRON.parse(XRON.stringify(data))` round-trip identity verified by CRC32 (`@C`) checksums and `@N` row-cardinality guards.

- **Interactive Playground (`o200k_base`):** [gordongeraghty.github.io/XRON](https://gordongeraghty.github.io/XRON/)
- **Format Specification:** [FORMAT_SPEC.md](FORMAT_SPEC.md)
- **Benchmarks & Token Floor Study:** [BENCHMARKS.md](BENCHMARKS.md)
- **Fuzz & Verification Record:** [docs/VERIFICATION.md](docs/VERIFICATION.md) (`0 / 36,000+` adversarial failures)
- **Author Write-Up:** [gordongeraghty.com/work/xron](https://gordongeraghty.com/work/xron)

---

## Why XRON? Beat the 8-10 KiB MCP Inline Spill Limit in One Turn

Late-2026 coding and agent hosts silently punish large JSON tool replies:

- **VS Code Copilot** spills MCP replies above `8,192 B` to a temporary disk file.
- **OpenAI Codex CLI** middle-cuts `CallToolResult` above `10,000 B`.
- **Google Antigravity** spills replies above `10,240 B` to disk, forcing an extra file-read turn.

A routine 120-row analytics or database query returns `33,542 B` (`11,744` `o200k_base` tokens) of pretty JSON. Wrapping any existing `stdio` MCP server in `xron-mcp --wrap` compresses that exact payload **losslessly** to `4,791 B` (`3,797` tokens: `-85.7%` wire bytes, `-67.7%` tokens) so it lands inline in a single turn.

---

## Quick Start

### 1. Library (`xron-format` v0.5.0, 0 runtime dependencies)

```bash
npm install xron-format
```

```typescript
import { XRON } from 'xron-format';

const data = [
  { id: 1001, name: 'Alice', dept: 'Sales', joined: '2026-01-01T00:00:00Z' },
  { id: 1002, name: 'Bob', dept: 'Sales', joined: '2026-01-02T00:00:00Z' },
  { id: 1003, name: 'Carol', dept: 'Engineering', joined: '2026-01-03T00:00:00Z' },
];

// BPE token-aware 'auto' mode never makes a net-negative swap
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

### 2. Zero-Dependency Dual-Mode MCP Server & Proxy (`xron-mcp` v0.3.0)

`xron-mcp` has **zero third-party runtime dependencies** (pure Node.js 20+ `stdio` JSON-RPC 2.0 + `xron-format`) and runs in two modes:

- **Standalone Mode (`npx -y xron-mcp`):** Exposes `xron_compress`, `xron_decompress`, and `xron_analyze` with read-only MCP annotations and workspace path-traversal protection.
- **Proxy Wrap Mode (`npx -y xron-mcp --wrap <cmd> [args...]`):** Wraps any upstream `stdio` MCP server, passing through `isError: true` replies and small payloads (`< 150` bytes) untouched without adding format hints.

#### One-Click & Copy-Paste IDE Configurations

- **Cursor / VS Code / Antigravity (`mcp_config.json`):**

```json
{
  "mcpServers": {
    "xron-mcp": {
      "command": "npx",
      "args": ["-y", "xron-mcp@latest"]
    }
  }
}
```

- **Claude Code Marketplace:**

```text
/plugin marketplace add gordongeraghty/XRON
```

- **OpenCode (`opencode.jsonc`):**

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "xron-mcp": {
      "type": "local",
      "command": ["npx", "-y", "xron-mcp@latest"],
      "enabled": true,
      "environment": {}
    }
  }
}
```

- **Glama / Official MCP Registry:** Published as `io.github.gordongeraghty/xron-mcp`.

### 3. CLI (`xron-cli` v0.4.0)

```bash
npx xron-cli compress data.json --level auto --min-size 150 -o data.xron
npx xron-cli decompress data.xron -o restored.json
npx xron-cli analyze data.json --exact-tokens
```

---

## When XRON Helps vs When Raw JSON Wins

| Payload Shape | Expected `o200k_base` Outcome | Recommendation |
| :--- | :--- | :--- |
| **Wide categorical tables (100+ rows, repeated strings/enums)** | **65% to 80% token reduction** | Use `level: 'auto'` or `3` |
| **Standard business/CRM records (500 rows, mixed types)** | **55% to 65% token reduction** | Use `level: 'auto'` (BPE token-aware) |
| **120-row BigQuery / Ads MCP responses (33 KB pretty JSON)** | **~68% token reduction, -86% bytes** | Wrap upstream server with `xron-mcp --wrap` |
| **Unique UUIDs / high-entropy flat rows** | **~20% token reduction** | Schema header still removes repeated keys |
| **Small configs (`< 150 B`) or non-repeating nested trees** | **0% gain (raw JSON wins)** | `level: 'auto'` returns raw `JSON.stringify` |

---

## The 3-Layer Context-Economy Stack

XRON focuses strictly on **structured JSON data**. It composes cleanly with terminal and local-inference tools:

| Layer | Tool | What It Handles |
| :--- | :--- | :--- |
| **1. Structured JSON & Data MCPs** | **`XRON` (`xron-format` / `xron-mcp`)** | Database, BigQuery, Ads, and RAG JSON arrays (`-50%` to `-80%` tokens, 100% lossless) |
| **2. Shell, Build Logs & HTML** | **`rtk` / `fastsh`** | Verbose terminal stdout, test logs, and scraped HTML |
| **3. Local GPU Inference & Critique** | **`Fusion Bridge`** | Multi-file packing and cross-family diff critiques on local `llama-server` / Ollama |

---

## Workspace Packages

| Package | Version | Role | Dependencies |
| :--- | :--- | :--- | :--- |
| [`xron-format`](packages/format) | `0.5.0` | Core encoder/decoder + BPE token-aware `auto` | `0` runtime deps |
| [`xron-mcp`](packages/mcp) | `0.3.0` | Dual-mode MCP server & `--wrap` proxy | `xron-format` only |
| [`xron-cli`](packages/cli) | `0.4.0` | Pipe-friendly CLI (`compress`, `decompress`, `analyze`) | `xron-format` only |
| [`xron-langchain`](packages/integrations/langchain) | `0.2.0` | LangChain.js output parser & compressor | `xron-format` |
| [`xron-llamaindex`](packages/integrations/llamaindex) | `0.2.0` | LlamaIndex.TS output parser & node postprocessor | `xron-format` |
| [`xron-vercel`](packages/integrations/vercel) | `0.2.0` | Vercel AI SDK message/tool compressor | `xron-format` |

## License

MIT
