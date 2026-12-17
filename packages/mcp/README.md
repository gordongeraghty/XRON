# xron-mcp: Zero-Dependency Dual-Mode MCP Server & Proxy

`xron-mcp` (`v0.3.0`) has **zero third-party runtime dependencies** (only `xron-format` and Node.js 20+ built-ins) and runs in two modes over `stdio`:

1. **Standalone Mode (`npx -y xron-mcp`):** Exposes read-only annotated tools (`xron_compress`, `xron_decompress`, `xron_analyze`) for Claude Code, Cursor, Antigravity, VS Code Copilot, OpenCode, Glama, and the Official MCP Registry.
2. **Proxy Wrap Mode (`npx -y xron-mcp --wrap <cmd> [args...]`):** Wraps any upstream `stdio` MCP server (BigQuery, Postgres, Google Ads, analytics) and losslessly compresses JSON tool replies to keep them underneath 8-10 KiB IDE inline spill limits.

## Features

- **Zero Transitive CVEs:** Pure Node.js `stdio` JSON-RPC 2.0 (no `@modelcontextprotocol/sdk` or Express/HTTP dependencies).
- **Small-Payload & Error Guards:** Skips `isError: true` replies and payloads below `minCompressSize` (default `150` bytes via `--min-size` or `XRON_MIN_COMPRESS_SIZE`), never inflating `{"a":1}` with a format hint.
- **Workspace Path Airlock:** `file_path` inputs in `xron_compress` and `xron_analyze` reject `..` and symlink escapes outside `process.cwd()`.
- **Host Inline Ceiling Reporting:** `xron_analyze` checks whether compressed output fits inside VS Code Copilot (`7,800 B`) and Antigravity/Codex (`8,800 B`) inline limits.

## Configuration

### Standalone Mode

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

### Proxy Wrap Mode (`--wrap`)

```json
{
  "mcpServers": {
    "bigquery-compressed": {
      "command": "npx",
      "args": ["-y", "xron-mcp@latest", "--wrap", "npx", "-y", "@ergut/mcp-bigquery-server"],
      "env": {
        "GOOGLE_CLOUD_PROJECT": "your-project-id"
      }
    }
  }
}
```

## License

MIT
