# Contributing to XRON

Thanks for your interest in contributing to XRON — the lossless serialisation format that cuts LLM token costs by up to 80%.

## Prerequisites

- Node.js. The published package supports Node.js 20 or newer, and CI runs Node 20 and 22. The build and test tools ask for Node.js 22.18 or newer, or 24.11 or newer.
- npm (ships with Node)

## Local Development Setup

XRON is a **single npm package**, `xron-format`, with zero runtime dependencies. There are no npm workspaces.

```bash
git clone https://github.com/gordongeraghty/XRON.git
cd XRON
npm ci
```

The one package contains everything:

| Part | Source | Exposed as |
|------|--------|------------|
| Core library | `src/index.ts` | `xron-format` |
| CLI | `src/cli/` | `xron` binary |
| MCP server and `--wrap` proxy | `src/mcp/` | `xron-mcp` binary |
| Combined launcher | `src/bin.ts` | `xron-format` binary (used by `npx -y xron-format@latest`) |
| Framework integrations | `src/integrations/` | `xron-format/langchain`, `/llamaindex`, `/vercel` |
| Agent skill | `skills/xron/` | Shipped as files in the package |

The playground in `site/` is a separate private app with its own lockfile. Install it only if you are changing it: `npm ci --prefix site`.

## Building

```bash
# Library, CLI, MCP server and type declarations, into dist/
npm run build

# Playground (needs the root build above first)
npm ci --prefix site
npm run build --prefix site
```

## Running Tests

```bash
# Build first: the CLI and MCP tests run the files in dist/
npm run build

# Run the full Vitest suite
npm test

# Watch mode for active development
npm run test:watch
```

All tests must pass before submitting a PR. The test suite includes property-based generative tests that verify lossless round-trip behaviour across randomised payloads.

To search longer for silent changes, run `XRON_SEARCH_SECONDS=60 npx vitest run tests/format/silent-change-search.test.ts`.
In PowerShell: `$env:XRON_SEARCH_SECONDS=60; npx vitest run tests/format/silent-change-search.test.ts; Remove-Item Env:XRON_SEARCH_SECONDS`.

## Development Commands

| Command | Description |
|---------|-------------|
| `npm run build` | Build the package (ESM + CJS + types) |
| `npm test` | Run all tests with Vitest |
| `npm run test:watch` | Run tests in watch mode |
| `npm run lint` | Type-check with TypeScript |
| `npm run doctor` | Self-test the built MCP server (needs `npm run build`) |
| `npx vitest run tests/format/benchmarks/token-count.test.ts` | Compare estimated token counts per level |

## Project Structure

```
src/
  index.ts                 Main entry point, XRON namespace, analyze()
  bin.ts                   Launcher that picks the CLI or the MCP server
  stringify.ts             Serialisation engine
  parse.ts                 Deserialisation engine
  types.ts                 Core type definitions
  pipeline/                Compression layers
  format/                  Header formatting, parsing and escaping
  utils/                   Shared utilities
  cli/                     CLI tool
  mcp/                     MCP server and --wrap proxy
  integrations/            LangChain, LlamaIndex and Vercel AI SDK adapters
tests/                     Vitest suite (format, cli, mcp, integrations, contracts)
skills/xron/               Agent skill
site/                      Playground (Vite + React)
scripts/token-table.mjs    Reproduces the token table in docs/VERIFICATION.md
scripts/mcp-reply-size.mjs Measures a tool reply sent through --wrap
examples/
  openai-node.ts           OpenAI SDK integration example
  anthropic-sdk.ts         Anthropic SDK integration example
  google-gemini.ts         Google Gemini integration example
  cookbook/                Short integration samples
```

## Pull Request Process

1. **Fork** the repository and create a feature branch from `master`.
2. Make your changes. Run `npm run build`, `npm run lint`, `npm test` and `npm run doctor`. CI runs these and the playground build on Linux, Windows and macOS. It does not run on draft PRs.
3. Write clear commit messages describing *why*, not just *what*.
4. Open a PR against `master` with a short description and test plan.
5. Ensure CI checks pass before requesting review.

### Code Guidelines

- All changes must pass `npm test` — lossless round-trip tests are the primary correctness guarantee.
- New compression techniques should be added as new pipeline layers with clear entry/exit contracts.
- A change to the encoder or parser needs a case in `tests/format/lossless-property.test.ts` and a longer run of the silent-change search.
- The format must remain human-readable at Level 1.
- Performance matters: compare the time before and after a change to the encoder or parser.
- Keep PRs focused — one feature or fix per PR where possible.

### What Makes a Good Contribution

- **Bug fixes** with a regression test
- **New compression layers** that demonstrably reduce token counts without breaking losslessness
- **Benchmark improvements** with before/after numbers
- **Integration examples** for popular AI frameworks (add to `examples/cookbook/`)
- **Documentation** fixes and clarifications

## Code of Conduct

Be respectful, constructive, and inclusive. We're building tools to make AI more efficient for everyone.

## Questions?

Open an issue on [GitHub](https://github.com/gordongeraghty/XRON/issues) if anything is unclear.
