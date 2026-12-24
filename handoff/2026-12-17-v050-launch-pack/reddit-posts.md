# Staggered Reddit Posts (Manual Submission, Space 2 to 3 Days Apart)

## Day 1: `r/mcp`
- **Title:** `I built a zero-dependency MCP proxy (xron-format) that losslessly compresses 30+ KB JSON tool responses under the 8-10 KB IDE disk-spill limit`
- **Body:**

```text
If you wrap database, BigQuery, Postgres, or analytics APIs as MCP servers, you hit two bottlenecks fast: repeated JSON keys eat thousands of tokens per call, and responses over 8-10 KB trigger temp-file disk spills or middle-truncation in VS Code Copilot (8,192 B through v1.145, 20,480 B from v1.146), Codex CLI (10,000 B), and Antigravity (10,240 B), costing an extra file-read turn.

I built `xron-format` (MIT, zero third-party runtime dependencies, Node 20+) on top of XRON, a deterministic lossless tabular/schema format I've been fuzz-testing over the past few months.

How `--wrap` works in `mcp_config.json`:
- Drop `"command": "npx", "args": ["-y", "xron-format@latest", "--wrap", "npx", "-y", "your-db-mcp"]` around any stdio MCP server.
- Non-JSON text, images, errors (`isError: true`), and small JSON replies (`< 150 B`) pass through untouched with zero added hint tokens.
- Structured JSON arrays/tables compress through XRON's BPE token-aware `auto` pipeline with a 1-line grammar hint and CRC32 checksum (`@C`).

Measured with real `o200k_base` on a 120-row analytics query:
- Standard pretty JSON from upstream MCP: 33,542 bytes (11,744 tokens) -> spills to disk
- Wrapped with `xron-format --wrap`: 4,791 bytes (3,797 tokens, -85.7% bytes / -67.7% tokens) -> stays inline in 1 turn, 100% lossless `XRON.parse()` round-trip.

It also runs standalone (`npx -y xron-format@latest`) exposing `xron_compress`, `xron_decompress`, and `xron_analyze` if you want your agent to inspect or pack workspace `.json` files on demand.

Repo: https://github.com/gordongeraghty/XRON
Verification & fuzz failure log: https://github.com/gordongeraghty/XRON/blob/master/docs/VERIFICATION.md
Interactive o200k_base playground: https://gordongeraghty.github.io/XRON/
```

## Day 4: `r/ClaudeAI` (Includes Mandatory Rule 7 Disclosure)
- **Title:** `Cutting structured JSON MCP tool outputs by 50-80% in Claude Code without losing a single field (xron-format, MIT)`
- **Body:**

```text
Disclosure (Rule 7): Free, open-source (MIT), zero runtime third-party dependencies, no cloud service or telemetry. In Claude Code, it runs locally via `/plugin marketplace add gordongeraghty/XRON` or as a `--wrap` stdio proxy in `.mcp.json` in front of noisy JSON MCP servers so Claude reads compact tabular schemas instead of repeated JSON keys.

When Claude Code queries data-heavy MCP tools (SQL, BigQuery, analytics, issue lists), most of the context window goes to repeated keys, quotes, and braces. LLM summarisation saves tokens at the cost of dropped rows or invented numbers, while raw JSON burns your 5-hour usage window fast.

XRON (`xron-format@0.7.0`) is an algorithmic lossless encoder (`XRON.parse(XRON.stringify(data))` deep-equals the input):
- 120-row reporting query: 11,744 tokens (33.5 KB pretty JSON) -> 3,797 tokens (4.79 KB XRON).
- 30-column categorical table (500 rows): 150,003 tokens -> 30,261 tokens (-79.8%).
- Small configs (< 150 B) or non-repeating nested objects: `auto` mode returns raw JSON automatically so you never pay header overhead.
- Fuzz-tested across 36,000+ adversarial nested payloads (BigInts, UTC offsets, delimiter collisions) with 0 round-trip failures documented in `docs/VERIFICATION.md`.

Install in Claude Code:
`/plugin marketplace add gordongeraghty/XRON`

Repo: https://github.com/gordongeraghty/XRON
Live browser playground: https://gordongeraghty.github.io/XRON/
```

## Day 7: `r/LocalLLaMA` (Focus on 32K/64K KV-Cache Preservation)
- **Title:** `Fitting 3x more structured tool/RAG rows into a 64K local KV cache without lossy summarisation (XRON v0.7.0, MIT)`
- **Body:**

```text
On local 24B-27B models (I run Gemma 4 26B-A4B and Qwen 3.8 27B in llama-server Router Mode capped at 64K q8_0 context on a 12 GB laptop GPU), raw JSON from RAG chunks or database MCP tools eats KV cache fast.

I open-sourced XRON (`gordongeraghty/XRON`, MIT, zero dependencies), a lossless tabular/schema serialisation format and stdio MCP proxy (`npx -y xron-format@latest --wrap`) built specifically around real BPE token boundaries rather than raw byte count:

- Eliminates repeated keys (`@S`), repeated multi-token strings (`@D`), shared URL/email prefixes (`@T`), and long sequential IDs/timestamps (`@X`) while keeping Level 1/2/3 directly readable by 12B-27B models with a 1-line header hint.
- BPE token-aware `auto` mode: refuses substitutions that shrink characters while inflating BPE tokens (for example, `"Sales"` is 1 token in o200k_base while `"$0"` is 2 tokens; `245` is 1 token while `+1` is 2 tokens), and falls back to raw JSON on small non-repeating objects.
- Strictly lossless (`0 / 36,000+` adversarial fuzz failures, CRC32 `@C` checksum + `@N` row count guard).

Repo: https://github.com/gordongeraghty/XRON
Token floor & BPE attribution study: https://github.com/gordongeraghty/XRON/blob/master/BENCHMARKS.md
```
