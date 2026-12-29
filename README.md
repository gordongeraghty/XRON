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

**XRON** (Extensible Reduced Object Notation) is a text format that writes JSON tables in less space, so that a language model reads fewer tokens. Code can decode it back to the same JSON data. The npm package `xron-format` holds a library, a command-line tool and an MCP server, with no runtime dependencies. MCP (Model Context Protocol) is the way apps such as Claude Code, Cursor and Codex connect an agent to tools.

> **Upgrading from 0.4.1 or earlier, or using the `v0.7.0` release from GitHub?** Those versions can return wrong data with no error. Read [Upgrading](docs/upgrading.md) before you reuse text they wrote.

## Start in 60 seconds

You need Node.js 20 or newer. Open a terminal and run `node --version`. If it fails or shows a lower number, install Node.js from [nodejs.org](https://nodejs.org).

1. **Connect it.** For Claude Code, run this in your project folder. For other apps, use an install button above or the [30-second setup](#30-second-setup).

   ```bash
   claude mcp add xron "--" npx -y xron-format@latest
   ```

2. **Check that XRON runs.** Look for `ok=true | PASS`. This does not check your app; step 3 does.

   ```bash
   npx -y xron-format@latest doctor
   ```

3. **Restart your app, then paste this into the chat.** Put a JSON file of records in the project first.

   ```text
   Use the xron_analyze tool with file_path "data.json" and tell me how many tokens XRON saves on it.
   ```

   **Check:** the agent uses `xron_analyze` and gives you token counts. If it has no such tool, see [Troubleshooting](docs/troubleshooting.md).

## What XRON solves

JSON repeats every key on every row. A database or reporting tool that returns hundreds of rows spends much of the model's context on those repeats. XRON writes the keys once. Many MCP hosts also save or cut tool replies above a size limit ([current limits](docs/mcp-guide.md#host-size-limits)), so a smaller reply is more likely to arrive whole.

## Will it help my data?

XRON makes a table only when the **top-level value** is an array of two or more objects that have the same two or more keys, in the same order. `{"rows": [...]}` is written inline with every key repeated, so pass the array itself: `XRON.stringify(reply.rows)`.

| Your data | What to expect |
| :--- | :--- |
| An array of many records with repeated values | The best case |
| An array of records with mostly unique text | A smaller saving, mostly from the keys |
| Records inside another object, such as `{"rows": [...]}` | Little saving. [Pass the array itself](docs/choosing-a-level.md#tables-must-be-the-top-level-value) |
| Small objects and nested settings | Little or none. `auto` often returns plain JSON |

One measured case: a 120-row tool reply used 68.5% fewer tokens than pretty JSON, and 51.0% fewer than minified JSON ([method and figures](https://github.com/gordongeraghty/XRON/blob/master/BENCHMARKS.md)). Your data will differ, so [measure it](docs/choosing-a-level.md#measure-your-own-data).

## Start here

| Your situation | Read this | Done when |
| :--- | :--- | :--- |
| First setup in an MCP app | [Quick start](docs/quick-start.md) | `doctor` passes and your agent lists three `xron` tools |
| Shrinking the replies of another MCP server | [MCP guide](docs/mcp-guide.md) | A large reply starts with `[XRON lossless table` |
| Using it in your own code | [Reference](docs/reference.md) and [Integrations](docs/integrations.md) | `parse` with `strictValidation: true` returns your data |
| Upgrading from an older version | [Upgrading](docs/upgrading.md) | `npm ls xron-format` shows 0.7.2 or newer |
| Something is not working | [Troubleshooting](docs/troubleshooting.md) | The check for your symptom passes |

## How XRON works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/gordongeraghty/XRON/master/docs/assets/architecture-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/gordongeraghty/XRON/master/docs/assets/architecture-light.svg">
  <img width="100%" alt="An MCP server's JSON reply passes through XRON and reaches the agent as a shorter table" src="https://raw.githubusercontent.com/gordongeraghty/XRON/master/docs/assets/architecture-light.svg">
</picture>

*The figures in this picture come from a measurement made with v0.3.0. For current figures, see [BENCHMARKS.md](https://github.com/gordongeraghty/XRON/blob/master/BENCHMARKS.md).*

This JSON:

```json
[
  { "id": 1001, "name": "Alice Johnson", "team": "Paid Search", "active": true, "joined": "2026-01-05" },
  { "id": 1002, "name": "Bob Smith", "team": "Paid Search", "active": true, "joined": "2026-01-06" },
  { "id": 1003, "name": "Carol Williams", "team": "Paid Social", "active": false, "joined": "2026-01-07" },
  { "id": 1004, "name": "Dave Brown", "team": "Paid Search", "active": true, "joined": "2026-01-08" },
  { "id": 1005, "name": "Eve Davis", "team": "Paid Social", "active": true, "joined": "2026-01-09" }
]
```

becomes this with `XRON.stringify(data, { level: 'auto' })` (the cells are separated by tabs):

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

`@S` names the columns. `@N5` says that five rows follow. `@C` is a checksum. `~` means "same as the row above", and `+86400s` means "one day after the row above". The full syntax is in [FORMAT_SPEC.md](https://github.com/gordongeraghty/XRON/blob/master/FORMAT_SPEC.md).

## 30-second setup

Every option below uses the same package, `xron-format` v0.7.2.

| MCP app | Add XRON with |
| :--- | :--- |
| Claude Code | `claude mcp add xron "--" npx -y xron-format@latest` |
| Codex | `codex mcp add xron "--" npx -y xron-format@latest` |
| Antigravity | `agy mcp add xron "--" npx -y xron-format@latest` |
| OpenCode | `opencode mcp add xron "--" npx -y xron-format@latest` |
| VS Code (Copilot) | The button above, or `MCP: Add Server` in the command palette |
| Cursor | The button above, or `~/.cursor/mcp.json` |
| Windsurf (now Devin Desktop) | "Open MCP config file" in Cascade's MCP menu |

Keep the quotes around `"--"`: Windows PowerShell can drop the dashes without them. The Claude Code and OpenCode commands add XRON to the current project only; [Quick start](docs/quick-start.md#step-3-add-xron-to-your-mcp-app) shows how to add it to every project.

The config file for each app is also in [Quick start](docs/quick-start.md#step-3-add-xron-to-your-mcp-app). The [config builder](https://gordongeraghty.github.io/XRON/#/mcp-config) writes it for you.

**Wrap another MCP server** to shrink its JSON replies ([guide](docs/mcp-guide.md#wrap-mode)). Replace that server's existing entry with the wrapped one, and do not keep both:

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

**Library:**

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
```

**Command line:**

```bash
npx -y xron-format@latest compress data.json -o data.xron
npx -y xron-format@latest decompress data.xron -o restored.json
npx -y xron-format@latest analyze data.json
```

## Which tool to use

| You want to | Use |
| :--- | :--- |
| Shrink what another MCP server returns | `--wrap` |
| Let the agent read a large JSON file in fewer tokens, without opening it first | `xron_compress` with `file_path` |
| Find out whether XRON helps on a file | `xron_analyze` |
| Get exact JSON back from XRON text | `xron_decompress` |
| Compress data in your own code before a model call | The library |
| Convert files in a script | The command line |

## Levels

- `auto` (command line and MCP default) picks a level, or plain JSON, by estimated token count.
- `2` (library default) writes repeated text once and never writes delta columns (values stored as a change from the row above, such as `+86400s`).
- `1` is the easiest to read, and `3` is the most compact in characters. See [Choosing a level](docs/choosing-a-level.md).

## What lossless means, and what it does not

Lossless means that **code** can decode XRON back to the same JSON data. It does not mean that a model answers as well from XRON as from JSON, so test with your own model. In delta columns a model has to add values up from earlier rows.

Some values are not JSON data. Read [what does not round-trip](docs/reference.md#what-does-not-round-trip). Always pass `strictValidation: true` to `parse` if a damaged document should throw rather than warn.

## Safety and privacy

- XRON runs on your computer and makes no network calls. A server you wrap receives the same environment variables as XRON and can use the network itself.
- `file_path` is limited to the folder the server was started in. See [PRIVACY.md](PRIVACY.md).
- Do not put passwords or connection strings in a config file that is committed to a repository.
- `@latest` can pick up a new release the next time your app starts. You can [pin a version](docs/quick-start.md#pinned-or-offline-install).

## FAQ

<details>
<summary>Does my model need to learn XRON?</summary>

There is nothing to install in the model. A model reads the text as it is, but it may not read it as well as JSON. In `--wrap` mode, a one-line legend goes above each compressed reply. Test with your own questions.
</details>

<details>
<summary>Why did I get plain JSON back?</summary>

`auto` returns JSON when no level has a lower estimated token count, or when the input is below the minimum size. See [Troubleshooting](docs/troubleshooting.md).
</details>

<details>
<summary>Can I use it without MCP?</summary>

Yes. Use the library or the command line.
</details>

<details>
<summary>How do I remove it?</summary>

Delete the `xron` entry from your app's MCP config, or see [Remove XRON](docs/quick-start.md#remove-xron).
</details>

## The 3-layer context stack

| Layer | Tool | What it handles |
| :--- | :--- | :--- |
| **1. JSON from data tools** | **XRON** (`xron-format`) | Arrays of records from databases, reporting APIs and retrieval |
| **2. Shell output, build logs and HTML** | **`rtk` / `fastsh`** | Long terminal output, test logs and scraped pages |
| **3. Local models and review** | **[Fusion Bridge](https://github.com/gordongeraghty/fusion-bridge)** | Reading many files and reviewing diffs on a local model |

## Documentation

All guides are listed in the [documentation hub](docs/README.md). Also: [format](https://github.com/gordongeraghty/XRON/blob/master/FORMAT_SPEC.md), [benchmarks](https://github.com/gordongeraghty/XRON/blob/master/BENCHMARKS.md), [verification](docs/VERIFICATION.md), [architecture](https://github.com/gordongeraghty/XRON/blob/master/ARCHITECTURE.md), [changelog](CHANGELOG.md), [security](SECURITY.md) and the [playground](https://gordongeraghty.github.io/XRON/).

## Listings

- npm: [`xron-format`](https://www.npmjs.com/package/xron-format)
- [MCP Registry](https://registry.modelcontextprotocol.io/): `io.github.gordongeraghty/xron`
- [Serverdex](https://serverdex.io/server/io-github-gordongeraghty-xron)

[![XRON Compression Engine, CLI & MCP Proxy – listed on Serverdex](https://serverdex.io/brand/badge.svg)](https://serverdex.io/server/io-github-gordongeraghty-xron?utm_source=badge)

## License

MIT. See [LICENSE](LICENSE).
