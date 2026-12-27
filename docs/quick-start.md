# Quick start

Connect XRON to your MCP app and compress your first file. MCP (Model Context Protocol) is how apps such as Claude Code, Cursor and Codex give an agent extra tools. If you only want the library or the command line, go to [step 6](#step-6-use-the-command-line-or-the-library).

## Step 1: Check Node.js

Open a terminal and run:

```bash
node --version
```

**Check:** the version is 20 or newer. If the command fails or shows a lower number, install Node.js from [nodejs.org](https://nodejs.org).

## Step 2: Run the self-test

```bash
npx -y xron-format@latest doctor
```

`npx` downloads the package the first time, then runs it.

**Check:** you see this line.

```text
ok=true | PASS | xron-format v0.7.1 | round_trip=true small_passthrough=true path_airlock=true
```

## Step 3: Add XRON to your MCP app

Use one section. A config file that already has other servers only needs the `xron` entry added. In the commands, keep the quotes around `"--"`: Windows PowerShell can drop the dashes without them.

### Claude Code

```bash
claude mcp add xron "--" npx -y xron-format@latest
```

This adds XRON to the current project only, so run it in your project folder. For every project, add `--scope user` before `xron`.

To share the server with a project, put this in `.mcp.json` at the project root:

```json
{
  "mcpServers": {
    "xron": { "command": "npx", "args": ["-y", "xron-format@latest"] }
  }
}
```

The repository is also a Claude Code plugin marketplace, which adds the server and the skill:

```text
/plugin marketplace add gordongeraghty/XRON
/plugin install xron@xron
```

### Codex

```bash
codex mcp add xron "--" npx -y xron-format@latest
```

Or add this to `~/.codex/config.toml` (for one project that you have marked as trusted, `.codex/config.toml`):

```toml
[mcp_servers.xron]
command = "npx"
args = ["-y", "xron-format@latest"]
```

### Antigravity

```bash
agy mcp add xron "--" npx -y xron-format@latest
```

Or add this to `~/.gemini/config/mcp_config.json` (for one workspace, `.agents/mcp_config.json`):

```json
{
  "mcpServers": {
    "xron": { "command": "npx", "args": ["-y", "xron-format@latest"] }
  }
}
```

### OpenCode

```bash
opencode mcp add xron "--" npx -y xron-format@latest
```

This adds XRON to the current project only. For every project, add `--global` after `xron`.

Or add this to `opencode.jsonc` in the project, or `~/.config/opencode/opencode.jsonc`. This is the OpenCode V2 form. To switch a server off, V2 uses `"disabled": true`.

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "servers": {
      "xron": { "type": "local", "command": ["npx", "-y", "xron-format@latest"] }
    }
  }
}
```

### VS Code (Copilot)

Run `MCP: Add Server` from the command palette. Or add this to `.mcp.json` at the workspace root, or to `~/.copilot/mcp-config.json`:

```json
{
  "mcpServers": {
    "xron": { "type": "stdio", "command": "npx", "args": ["-y", "xron-format@latest"] }
  }
}
```

The older `.vscode/mcp.json` file belongs to the Local harness, which VS Code has deprecated and plans to remove in February 2027.

### Cursor

Add this to `~/.cursor/mcp.json` (for one project, `.cursor/mcp.json`).

```json
{
  "mcpServers": {
    "xron": { "command": "npx", "args": ["-y", "xron-format@latest"] }
  }
}
```

### Windsurf (now Devin Desktop)

Choose "Open MCP config file" in Cascade's MCP menu. The file is `~/.config/devin/mcp_config.json`, or `%APPDATA%\devin\mcp_config.json` on Windows.

```json
{
  "mcpServers": {
    "xron": { "command": "npx", "args": ["-y", "xron-format@latest"] }
  }
}
```

**Check:** restart the app and ask your agent "Which xron tools do you have?". It names `xron_compress`, `xron_decompress` and `xron_analyze`.

## Step 4: Try it on a file

Save this as `data.json` in your project folder. The folder matters: the XRON tools can only read files inside the folder the server was started in.

```json
[
  { "id": 1001, "name": "Alice Johnson", "team": "Paid Search", "active": true, "joined": "2026-01-05" },
  { "id": 1002, "name": "Bob Smith", "team": "Paid Search", "active": true, "joined": "2026-01-06" },
  { "id": 1003, "name": "Carol Williams", "team": "Paid Social", "active": false, "joined": "2026-01-07" },
  { "id": 1004, "name": "Dave Brown", "team": "Paid Search", "active": true, "joined": "2026-01-08" },
  { "id": 1005, "name": "Eve Davis", "team": "Paid Social", "active": true, "joined": "2026-01-09" }
]
```

Paste this prompt:

```text
Use the xron_analyze tool with file_path "data.json" and tell me the token counts before and after.
```

**Check:** the tool reply holds `"inputTokens"`, `"outputTokens"` and `"will_compress": true`. This small sample saves little. Large tables save more.

Then try:

```text
Use xron_compress with file_path "data.json", then answer from the XRON result: which team has the most people? Do not open the file another way.
```

`auto` can store a value as a change from the row above, such as `+86400s`. When exact values matter, ask for level 2, which never does that:

```text
Use xron_compress with file_path "data.json" and level "2", then list the joined date for every person.
```

`xron_decompress` turns XRON back into JSON. It puts the full JSON in the chat, so you lose the saving.

**Check:** compare the answers with your file.

## Step 5: Shrink another server's replies (optional)

`--wrap` starts another MCP server and compresses its JSON replies. This example uses BigQuery, which needs your own Google Cloud project and sign-in:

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

Replace the server's existing entry with the wrapped one. If you keep both, the agent can still call the uncompressed one.

**Check:** run a query that returns several rows. The reply starts with `[XRON lossless table`.

Read [the MCP guide](mcp-guide.md#wrap-mode) before you wrap a different server. Some replies cannot be compressed, and some apps reject a compressed reply.

## Step 6: Use the command line or the library

With the `data.json` file from step 4:

```bash
npx -y xron-format@latest compress data.json -o data.xron
npx -y xron-format@latest decompress data.xron -o restored.json
```

**Check:** `data.xron` holds this (the cells are separated by tabs), and `restored.json` holds the same data as `data.json`. If an output file already exists, `-o` keeps its old content beside it as `<file>.bak`.

```text
@v3
@C 5ed8cf9d
@S A: id, name, team, active?b, joined
@X: 4
@N5 A
1001	Alice Johnson	Paid Search	1	2026-01-05
1002	Bob Smith	~	~	+86400s
1003	Carol Williams	Paid Social	0	+86400s
1004	Dave Brown	Paid Search	1	+86400s
1005	Eve Davis	Paid Social	~	+86400s
```

For the library:

```bash
npm install xron-format
```

```typescript
import { XRON } from 'xron-format';

const data = [
  { id: 1, name: 'Alice', team: 'Sales' },
  { id: 2, name: 'Bob', team: 'Sales' },
];
const encoded = XRON.stringify(data, { level: 'auto' });
const restored = XRON.parse(encoded, { strictValidation: true });
console.log(restored);
```

**Check:** the two objects are printed.

## Pinned or offline install

`@latest` can pick up a new release the next time your app starts. To stay on one version, name it:

```bash
npx -y xron-format@0.7.1 doctor
```

To start without reaching the npm registry, install once and point the config at the installed file:

```bash
npm install -g xron-format@0.7.1
npm root -g
```

```json
{
  "mcpServers": {
    "xron": { "command": "node", "args": ["<output of npm root -g>/xron-format/dist/mcp.js"] }
  }
}
```

On Windows, write the path with forward slashes, for example `C:/<your npm folder>/node_modules/xron-format/dist/mcp.js`, because a single backslash is not valid in JSON.

The global install also gives you the `xron`, `xron-mcp` and `xron-format` commands.

## Install from source

```bash
git clone https://github.com/gordongeraghty/XRON.git
cd XRON
npm ci
npm run build
node dist/bin.js doctor
```

Use `node <path>/XRON/dist/bin.js` wherever a guide says `npx -y xron-format@latest`. For the library, run `npm install <path>/XRON` in your own project.

## Remove XRON

1. Delete the `xron` entry, and any wrapped entry, from your app's MCP config. In Claude Code run `claude mcp remove xron`, and in Codex run `codex mcp remove xron`. For a wrapped server, put its own command back.
2. If you installed it, run `npm uninstall -g xron-format` or `npm uninstall xron-format`.
3. Delete any `.xron` files, and any `.bak` files that `-o` kept, that you no longer need.

**Check:** restart the app. Your agent no longer lists the `xron` tools.

## Next steps

- [Choosing a level](choosing-a-level.md): measure your own data.
- [Troubleshooting](troubleshooting.md): fix a failed step.
