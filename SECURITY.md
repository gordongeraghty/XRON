# Security Policy

## Supported Versions

Security fixes are applied to the latest release of the unified `xron-format` package (which bundles the core library, `xron` CLI, and `xron-mcp` server).

| Package | Current Version | Supported |
|---------|----------------|-----------|
| `xron-format` | Latest release | Yes |
| Older releases, including the legacy separate packages | N/A | No |

The agent skill in `skills/xron` is distributed with this repository and the `xron-format` package; it is covered by this policy at the release or commit you install it from.

## Reporting a Vulnerability

If you discover a security vulnerability in XRON, please report it responsibly.

**Do not open a public issue.** Instead, please report it privately via the GitHub Security tab.

### What to Include

- A description of the vulnerability
- Steps to reproduce
- The potential impact
- Any suggested fix (optional)
- Which package(s) are affected

## Response Timeline

| Stage | Timeframe |
|-------|-----------|
| Acknowledgement | Within 48 hours of receipt |
| Assessment | Within 7 days; we will confirm whether the report is accepted |
| Fix | Accepted vulnerabilities are patched promptly and disclosed after the fix is released |

## Scope

This policy covers the unified `xron-format` npm package and its source code in this repository:

- `src/`: core library and the combined launcher (`xron-format`)
- `src/cli/`: command-line tool (`xron`)
- `src/mcp/`: standalone MCP server and `--wrap` compression proxy (`xron-mcp`)
- `src/integrations/`: optional LLM framework adapters

It also covers the agent skill in `skills/xron`.

## Security Design

XRON is a **non-executable** data format. Key security properties:

- **No code execution**: XRON documents cannot contain or trigger executable code
- **No prototype pollution**: the parser never changes a prototype. Keys named `__proto__`, `constructor` and `prototype` become ordinary properties of the result, as with `JSON.parse`. If you deep-merge data from an untrusted source, filter these keys first, as you would for JSON.
- **No eval**: Parsing uses deterministic string operations only
- **Bounded recursion**: `parse` and `stringify` refuse data nested deeper than `maxDepth` (64 by default). Nesting is counted as it is decoded, so indented text and expanded text count too
- **Circular reference detection**: `XRON.stringify` throws on circular objects rather than entering infinite loops

### Parsing untrusted input

`XRON.parse` is a decompressor: a document's decoded form can be much larger than its encoded form. A crafted document can expand thousands of times.

- **Limit the size of the text** before you call `parse`. The library puts no limit on the decoded size, so also run `parse` where you can stop it. The `xron_decompress` tool accepts at most 10 MB and refuses a document that would decode to more than 100 million characters.
- **Pass `strictValidation: true`**, so checksum and row-count mismatches throw instead of logging a warning.
- **The checksum finds damage, not tampering.** Anyone who edits a document can write a new CRC32. `parse` also accepts a document with no `@C` line, in strict mode too. `xron_decompress` does not.

The default `maxDepth` of 64 applies in both modes.

## Dependency Policy

`xron-format` has **zero runtime dependencies**. Optional peer dependencies are `@langchain/core`, `gpt-tokenizer`, and `tiktoken`. This minimises supply-chain attack surface.
