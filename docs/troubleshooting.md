# Troubleshooting

## `xron_compress` or `level: 'auto'` returned raw JSON instead of `@v2`/`@v3`

This is intentional. When a payload is smaller than `minCompressSize` (default `150` bytes in `xron-mcp`, `0` in `xron-format` unless specified) or has no repeating structure where XRON headers save BPE tokens, `level: 'auto'` returns `JSON.stringify(value)` so you never pay a token penalty.

## `xron-cli analyze --exact-tokens` warns that `gpt-tokenizer` / `tiktoken` is missing

`xron-format` has zero runtime dependencies. Install `gpt-tokenizer` (recommended) or `tiktoken` in your project if you want exact `o200k_base` / `cl100k_base` counts in `XRON.analyze()`; otherwise XRON uses its built-in BPE heuristic and labels the output `(estimated)`.

## `XRON.parse()` throws `Checksum mismatch` or `Cardinality mismatch`

Pass `{ strictValidation: true }` only on complete XRON documents. If an LLM truncated the output or an upstream tool wrapped it in extra prose, `strictValidation: true` catches the corruption immediately rather than returning partial data.

## Windows `--wrap npx ...` spawn issues

Upgrade to `xron-mcp >= 0.3.0`. Earlier versions failed to resolve `.cmd` shims like `npx` on Windows or hijacked `--help` / `-v` flags intended for the wrapped server.

## BigInt values in `level: 'auto'`

`JSON.stringify` throws on `BigInt` values, so `level: 'auto'` detects `BigInt` leaves and never falls back to raw JSON, keeping `XRON.parse(XRON.stringify(x))` strictly lossless.
