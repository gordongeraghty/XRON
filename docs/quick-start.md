# Quick start

Set up `xron-format`, `xron-cli`, or `xron-mcp` in under two minutes.

## Prerequisites

- Node.js 20 or newer (`node --version`)

## 1. Library (`xron-format`)

```bash
npm install xron-format
```

```typescript
import { XRON } from 'xron-format';

const encoded = XRON.stringify(data, { level: 'auto', minCompressSize: 150 });
const restored = XRON.parse(encoded, { strictValidation: true });
```

## 2. CLI (`xron-cli`)

```bash
npx -y xron-format@latest compress data.json --level auto --min-size 150 -o data.xron
npx -y xron-format@latest decompress data.xron -o restored.json
npx -y xron-format@latest analyze data.json --exact-tokens
```

## 3. MCP Server & `--wrap` Proxy (`xron-mcp`)

Run the 15-second self-test first:

```bash
npx -y xron-format@latest doctor
```

Look for `ok=true | PASS` at the top of the output.

### Antigravity / Cursor / VS Code (`mcp_config.json`)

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

### Claude Code

```bash
claude mcp add xron -- npx -y xron-format@latest
```

Or install the full plugin and skill via the Claude Code Marketplace:

```text
/plugin marketplace add gordongeraghty/XRON
```

### Codex (`~/.codex/config.toml`)

```toml
[mcp_servers.xron]
command = "npx"
args = ["-y", "xron-format@latest"]
```

### OpenCode (`opencode.jsonc`)

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "xron": {
      "type": "local",
      "command": ["npx", "-y", "xron-format@latest"],
      "enabled": true,
      "environment": {}
    }
  }
}
```

Need a `--wrap` proxy config for BigQuery, Postgres, or another upstream MCP server? Use the [interactive MCP Config Builder](https://gordongeraghty.github.io/XRON/#/mcp-config) or see [MCP Guide](mcp-guide.md).
