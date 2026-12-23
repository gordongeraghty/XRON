# MCP Server & `--wrap` Proxy Guide

`xron-mcp` (bundled in `xron-format`) has zero third-party runtime dependencies and runs in two `stdio` modes:

## 1. Standalone Mode (`npx -y xron-format@latest`)

Exposes three read-only annotated tools (`readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`, `openWorldHint: false`):

| Tool | Purpose | Key Guardrails |
| :--- | :--- | :--- |
| `xron_compress` | Compresses `json_text` or workspace `file_path` into lossless XRON | Returns raw JSON unchanged if `< min_compress_size` (`150` B default) or if XRON cannot shorten it |
| `xron_decompress` | Parses XRON back to canonical JSON | Enforces strict `@C` CRC32 checksum and `@N` row-cardinality checks |
| `xron_analyze` | Reports token savings across Levels 1-3 and host byte limits | Checks VS Code Copilot (`7,800 B`) and Antigravity/Codex (`8,800 B`) inline ceilings |

Both `xron_compress` and `xron_analyze` enforce a workspace path airlock (`fs.realpathSync` + `path.relative`) blocking `..` and symlink escapes outside `process.cwd()`.

## 2. Proxy Wrap Mode (`xron-mcp --wrap <cmd> [args...]`)

Wrap any upstream `stdio` MCP server without modifying its source code:

```json
{
  "mcpServers": {
    "bigquery-compressed": {
      "command": "npx",
      "args": ["-y", "xron-format@latest", "--wrap", "npx", "-y", "@ergut/mcp-bigquery-server"],
      "env": {
        "GOOGLE_CLOUD_PROJECT": "your-project-id"
      }
    }
  }
}
```

### Proxy Guards

- **Error pass-through:** Responses with `isError: true` are never modified.
- **Minimum size guard:** Payloads smaller than `--min-size` (`150` bytes default, or `XRON_MIN_COMPRESS_SIZE`) pass through untouched with no `FORMAT_HINT`.
- **Never-worse guarantee:** If `XRON.stringify(..., { level: 'auto' })` falls back to raw JSON, or if `FORMAT_HINT + compressed` is not smaller in UTF-8 bytes than the original JSON, the raw JSON is returned unchanged.
- **Clean flag separation:** Flags for `xron-mcp` (`--min-size`, `--version`, `--help`) must appear *before* `--wrap`; everything after `--wrap` is passed verbatim to the upstream server.

## 3. Self-Test (`doctor`)

```bash
npx -y xron-format@latest doctor
```

Verifies lossless round-trip with `strictValidation: true`, small-payload pass-through (`{"a":1}`), and workspace path-traversal rejection.
