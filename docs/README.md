# XRON documentation

XRON writes JSON tables in less space, so that a language model reads fewer tokens. Code can decode it back to the same JSON data. Start with the quick start, then use the guide that matches your task.

## Start here

| Your situation | Read this | Done when |
| :--- | :--- | :--- |
| Setting up XRON for the first time | [Quick start](quick-start.md) | `doctor` prints `ok=true \| PASS` and your agent lists three `xron` tools |
| Shrinking the replies of another MCP server | [MCP guide](mcp-guide.md) | A large reply starts with `[XRON lossless table` |
| Deciding whether XRON is worth it for your data | [Choosing a level](choosing-a-level.md) | You have a token count for your own data |
| Calling XRON from code | [Reference](reference.md) and [Integrations](integrations.md) | `parse` with `strictValidation: true` returns your data |
| Upgrading from 0.4.1 or earlier, or from the `v0.7.0` GitHub release | [Upgrading](upgrading.md) | `npm ls xron-format` shows 0.7.2 or newer, and stored text is encoded again |
| Fixing a problem | [Troubleshooting](troubleshooting.md) | The check for your symptom passes |

## How-to guides

| Goal | Guide |
| :--- | :--- |
| Connect Claude Code, Codex, Antigravity, OpenCode, VS Code, Cursor or Windsurf | [Quick start](quick-start.md) |
| Wrap an MCP server, and know when a mode saves tokens | [MCP guide](mcp-guide.md) |
| Pick a level and measure the saving | [Choosing a level](choosing-a-level.md) |
| Use LangChain, LlamaIndex or the Vercel AI SDK | [Integrations](integrations.md) |
| Teach your agent when to use XRON | [XRON skill](../skills/xron/SKILL.md) |

## Reference and project documents

| Area | Document |
| :--- | :--- |
| Functions, options, flags, tool parameters, defaults | [Reference](reference.md) |
| Wire syntax | [Format specification](https://github.com/gordongeraghty/XRON/blob/master/FORMAT_SPEC.md) |
| Savings figures and how to repeat them | [Benchmarks](https://github.com/gordongeraghty/XRON/blob/master/BENCHMARKS.md) |
| How the round trip is tested | [Verification](VERIFICATION.md) |
| How the code is organised | [Architecture](https://github.com/gordongeraghty/XRON/blob/master/ARCHITECTURE.md) |
| What changed in each release | [Changelog](../CHANGELOG.md) |
| Reporting a vulnerability | [Security policy](../SECURITY.md) |
| Data handling | [Privacy](../PRIVACY.md) |
| Contributing | [Contributing](https://github.com/gordongeraghty/XRON/blob/master/CONTRIBUTING.md) |
| Code samples | [Examples](https://github.com/gordongeraghty/XRON/blob/master/examples/README.md) |
| Try it in a browser | [Playground](https://gordongeraghty.github.io/XRON/) |
