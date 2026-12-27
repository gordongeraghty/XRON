# MCP guide

`xron-format` is an MCP server that speaks over `stdio` (standard input and output). It runs in two modes. Setup for each app is in [Quick start](quick-start.md#step-3-add-xron-to-your-mcp-app).

## When XRON saves tokens

| How you use it | Saves tokens? | Why |
| :--- | :--- | :--- |
| `--wrap` around another server | Yes, for large JSON arrays | The reply is compressed before the model sees it |
| `xron_compress` with `file_path` | Yes, compared with reading the file | The model reads the XRON and never loads the JSON |
| Library or command line before the model call | Yes | Your code compresses before anything is sent |
| `xron_compress` with `json_text`, when the JSON is already in the chat | No | The JSON is already paid for, then sent again, then the XRON is added |

In every case, the data must have the right shape. XRON makes a table only when the top-level value is an array of objects. A wrapped server that returns `{"rows": [...]}` saves little. See [tables must be the top-level value](choosing-a-level.md#tables-must-be-the-top-level-value).

## Standalone mode

Start it with `npx -y xron-format@latest`. It offers three read-only tools:

| Tool | What it does |
| :--- | :--- |
| `xron_compress` | Turns `json_text` or a `file_path` into XRON, or returns plain JSON when XRON does not help |
| `xron_decompress` | Turns XRON back into JSON, with strict checks |
| `xron_analyze` | Reports sizes and estimated tokens at each level |

`file_path` is limited to the folder the server was started in. See [Privacy](../PRIVACY.md). Parameters are in [Reference](reference.md#mcp-tools).

### Prompts to copy

```text
Use xron_analyze with file_path "exports/report.json" and tell me whether XRON is worth using on it.
```

```text
Use xron_compress with file_path "exports/report.json" and summarise the data from the XRON result.
```

```text
Use xron_compress with file_path "exports/report.json" and level "2", then answer from the result. I need exact values.
```

Level 2 avoids delta columns (values stored as a change from the row above). `xron_decompress` gives exact values too, but it puts the full JSON in the chat, so you lose the saving.

## Wrap mode

```bash
npx -y xron-format@latest --wrap <command> [args...]
```

XRON starts the command, passes messages both ways, and rewrites only the text in `tools/call` replies. Options for XRON, such as `--min-size`, go before `--wrap`. Everything after `--wrap` belongs to the other server.

In your app's config, replace the server's existing entry with the wrapped one. If you keep both, the agent can still call the uncompressed one.

### What it changes

A text item in a reply is compressed only when all of these are true:

- The reply is not marked `isError: true`.
- The text starts with `{` or `[` and is valid JSON.
- It is at least 150 bytes (change with `--min-size`).
- It holds no number that JavaScript would round, such as a 19-digit ID written without quotes.
- `auto` chooses XRON over plain JSON.
- The XRON, with its one-line legend, is smaller in bytes than the original.

Then the text becomes a legend line and the XRON. Wrap mode always uses `auto`, which can write delta columns.

If the reply's `structuredContent` holds the same data as the compressed text, XRON removes it, so the data is not sent twice. If it holds anything else, it stays.

### What it does not do

- It does not change requests, errors, images or resources. In tool lists it changes one thing: it removes `outputSchema` (see below).
- It does not cut, split or cap a reply. A large reply stays large if it does not compress. Text over 10 MB passes through as it is.
- No flag switches it off for one tool.

### Tools with an output schema

A tool can declare an `outputSchema`. Clients such as the official MCP TypeScript SDK then refuse a reply without `structuredContent`. So wrap mode removes `outputSchema` from the tool list, and such clients accept compressed replies. If your app needs the schemas or `structuredContent`, do not wrap that server.

Versions before 0.7.2 left the schema in place, and the call failed with:

```text
MCP error -32600: Tool read_text_file has an output schema but did not return structured content
```

If you see this, use `xron-format@latest` and restart the app.

### The wrapped server's environment

The wrapped server receives the same environment variables as XRON and can use the network itself. Do not put passwords or connection strings in a config file that is committed.

### Windows: arguments with spaces or `&`

Write the argument as it is. XRON quotes it for you:

```json
"args": ["-y", "xron-format@latest", "--wrap", "npx", "-y", "@modelcontextprotocol/server-filesystem", "C:/My Data"]
```

Versions before 0.7.2 split such arguments and needed an extra pair of quotation marks inside each one. That form still works: XRON removes the outer pair. An argument that holds a line break is refused.

### Examples

A demo server, to see that wrapping works:

```json
{
  "mcpServers": {
    "everything-compressed": {
      "command": "npx",
      "args": ["-y", "xron-format@latest", "--wrap", "npx", "-y", "@modelcontextprotocol/server-everything"]
    }
  }
}
```

It is a test server with small replies, so most of them pass through unchanged. Some of its tools show environment variables, so do not leave it connected.

BigQuery, which needs `--project-id` (`--location` is optional):

```json
{
  "mcpServers": {
    "bigquery-compressed": {
      "command": "npx",
      "args": ["-y", "xron-format@latest", "--wrap", "npx", "-y", "@ergut/mcp-bigquery-server", "--project-id", "your-project-id"]
    }
  }
}
```

To measure wrap mode on a sample reply, clone the repository and run [`scripts/mcp-reply-size.mjs`](https://github.com/gordongeraghty/XRON/blob/master/scripts/mcp-reply-size.mjs).

## Host size limits

Many hosts save a large tool reply to a file, or cut it. These figures come from each vendor's pages and issue trackers. The Claude Code row was checked on 27 December 2026 and the others on 22 December 2026. We did not test them in each app, and they change.

| Host | Limit on one tool reply |
| :--- | :--- |
| Claude Code | 25,000 tokens (`MAX_MCP_OUTPUT_TOKENS`) and 50,000 characters of text; over that it is saved to a file |
| VS Code Copilot | 8,192 bytes up to v1.145, 20,480 bytes from v1.146 |
| GitHub Copilot CLI | 30 KB (v1.0.9 and later) |
| OpenAI Codex CLI | 10,000 bytes; the middle is cut |
| Google Antigravity | 10,240 bytes by default, then saved to a file |
| `context-mode` add-on (v2.2.23 and later) | Replaces MCP replies above 4,096 bytes |

`xron_analyze` compares its result with 7,800 bytes (VS Code Copilot) and 8,800 bytes (Codex and Antigravity). These are XRON's own cautious targets. Nothing in XRON enforces them.

With `context-mode`, limit its `PostToolUse` matchers to shell, file and fetch tools, so that XRON headers are not separated from their rows.

## Self-test

```bash
npx -y xron-format@latest doctor
```

It checks a round trip with strict validation, that a small reply passes through, and the folder limit on `file_path`. It does not check your app's config.
