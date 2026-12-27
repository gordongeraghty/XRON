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
- **No prototype pollution**: the parser drops keys named `__proto__`, `constructor` and `prototype`. Data that uses those names does not round-trip.
- **No eval**: Parsing uses deterministic string operations only
- **Bounded recursion**: Default maximum depth of 64 levels prevents stack overflow attacks
- **Circular reference detection**: `XRON.stringify` throws on circular objects rather than entering infinite loops

### Parsing untrusted input

`XRON.parse` is a decompressor: a document's decoded form can be substantially larger than its encoded form (dictionary and repeat encoding make expansion factors in the hundreds achievable by construction). When parsing XRON from an untrusted source, enforce a byte limit on the encoded input before calling `parse`, and pass `strictValidation: true` so checksum and cardinality mismatches throw instead of logging a warning. The default `maxDepth` of 64 applies in both modes.

## Dependency Policy

`xron-format` has **zero runtime dependencies**. Optional peer dependencies are `@langchain/core`, `gpt-tokenizer`, and `tiktoken`. This minimises supply-chain attack surface.
