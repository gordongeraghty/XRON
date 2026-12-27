# Reference

Exact functions, options, flags, tool parameters and defaults for `xron-format` 0.7.2.

## Library

```typescript
import { XRON } from 'xron-format';
```

The named exports `stringify`, `parse`, `analyze`, `recommend`, `stringifyStream` and `parseStream` are also available. The main package supports `import` and `require`. Node.js 20 or newer.

| Function | Returns | Notes |
| :--- | :--- | :--- |
| `XRON.stringify(value, options?)` | `string` | XRON text. With `level: 'auto'` it can be plain JSON |
| `XRON.parse(text, options?)` | `unknown` | Reads XRON and the JSON fallback |
| `XRON.analyze(value, options?)` | `Promise<XronAnalysis>` | Token counts for each level |
| `XRON.recommend(value, options?)` | `XronRecommendation` | A quick suggestion without encoding |
| `XRON.stringifyStream(value, options?)` | `AsyncIterable<string>` | The same text, one line at a time |
| `XRON.parseStream(source, options?)` | `AsyncIterable<unknown>` | Reads all chunks, then yields array items one by one |

The two stream functions hold the whole value in memory. They are for convenience and do not save memory.

### Options

| Option | Default | Meaning |
| :--- | :--- | :--- |
| `level` | `2` | `1`, `2`, `3` or `'auto'`. See [Choosing a level](choosing-a-level.md) |
| `minCompressSize` | `0` | With `'auto'` only: JSON smaller than this many bytes is returned as JSON |
| `strictValidation` | `false` | `parse` throws on a checksum or row-count mismatch instead of logging a warning |
| `costModel` | `'chars'` (`'tokens'` inside `'auto'`) | How the encoder judges whether a shortcut saves space |
| `tokenizer` | `'o200k_base'` | `'o200k_base'`, `'cl100k_base'` or `'claude'`. Picks the counter used by `analyze`. It does not change the output today |
| `maxDictSize` | `1024` | Most dictionary entries, up to 3906 |
| `minDictValueLength` | `2` | Shortest text put in the dictionary |
| `minDictFrequency` | `2` | Fewest occurrences for a dictionary entry |
| `deltaThreshold` | `3` | Fewest rows before delta columns are used |
| `deltaAnchorInterval` | `0` | With `N` above 0, every `N`th row of a delta column is written in full. Read such text with 0.7.0 or later |
| `deltaMonotonicIntegersOnly` | `false` | Use deltas only for integer columns that never change direction. Dates are not affected |
| `indent` | `2` | Has no effect on the output today |
| `maxDepth` | `64` | Deeper data throws, when encoding and decoding. For text from someone else, also read [Parsing untrusted input](../SECURITY.md#parsing-untrusted-input) |

### Damaged text

`parse` without `strictValidation` logs a warning and returns data, which can be wrong. Pass `{ strictValidation: true }` when the text could have been cut or edited. The command `xron decompress` and the LangChain and LlamaIndex output parsers do not use strict mode. The `xron_decompress` tool does.

Strict mode checks the `@C` line if there is one. It accepts XRON with no `@C` line. The `xron_decompress` tool refuses it.

### analyze and recommend

`analyze` returns `inputTokens` (minified JSON), `outputTokens`, `tokenMode`, `reduction` (percent), `schemas`, `dictEntries`, `deltaColumns` and `breakdown` (`level1Tokens`, `level2Tokens`, `level3Tokens`).

- Counts are exact only if `gpt-tokenizer` or `tiktoken` is installed. Then `tokenMode` is `'exact'`, otherwise `'estimated'`. `'claude'` is counted with an OpenAI tokenizer (`cl100k_base`), so its numbers are estimates even when `tokenMode` says `'exact'`.
- To measure what `stringify` with `level: 'auto'` returns, call `analyze(data, { level: 'auto', costModel: 'tokens' })`. Without `costModel`, `outputTokens` describes output chosen by character length, which can be a different text.
- `recommend` uses rough character estimates, and its percentages can be far too high. Use `analyze` for numbers.

### What does not round-trip

"The same data back" means the same **JSON** data. These do not come back unchanged:

| Input | Comes back as |
| :--- | :--- |
| An `undefined` field in a table | `null` (`JSON.stringify` would leave the key out) |
| `Map` | `{}` |
| A function, or a `toJSON` method | Its source text |
| `Date` | A `Date` or its ISO text, depending on where it sits |
| `NaN`, `Infinity` | `null` |

**Long numbers in JSON text.** `JSON.parse` itself rounds a number that JavaScript cannot keep, before XRON sees it. Examples are most whole numbers above about 9 quadrillion (2^53), such as the ID `1234567890123456789`, and some decimals with more than 15 digits. In your own code, keep such IDs as text or `BigInt`, and such decimals as text. The command line, `xron_compress` and wrap mode work from JSON text, so they check for this and pass the JSON on unchanged. At levels 1, 2 and 3 they give an error.

`BigInt` is kept. For other JavaScript values, pass `JSON.parse(JSON.stringify(data))` to `stringify`.

## Command line

```bash
npx -y xron-format@latest compress   [file.json] [-o <output>] [--level <1|2|3|auto>] [--min-size <bytes>]
npx -y xron-format@latest decompress [file.xron] [-o <output>]
npx -y xron-format@latest analyze    [file.json] [--exact-tokens]
```

After `npm install -g xron-format`, `xron compress` and the rest work directly, and `xron --help` lists them. With no file name, or `-`, input is read from standard input.

| Flag | Default | Meaning |
| :--- | :--- | :--- |
| `-o`, `--output <file>` | standard output | Write to a file. If the file exists, its old content is kept beside it as `<file>.bak` |
| `--level <1\|2\|3\|auto>` | `auto` | Compression level (`compress`) |
| `--min-size <bytes>` | `0` | With `auto`, smaller JSON is left as JSON (`compress`) |
| `--exact-tokens` | off | Warn if no tokenizer is installed (`analyze`) |
| `-v`, `--version` / `-h`, `--help` | | Version or help |

`analyze` compares byte size with the input file as written, and tokens with minified JSON. It uses an installed `gpt-tokenizer` or `tiktoken` that the package can find, so install both in the same project:

```bash
npm install xron-format gpt-tokenizer
npx xron analyze data.json --exact-tokens
```

Its token figures come from `analyze` without `costModel`, so they can differ from the text that `compress` writes.

## MCP server

| Command | What it does |
| :--- | :--- |
| `npx -y xron-format@latest` | Standalone server |
| `npx -y xron-format@latest --wrap <cmd> [args...]` | [Wrap mode](mcp-guide.md#wrap-mode) |
| `npx -y xron-format@latest --min-size <bytes> --wrap <cmd>` | Wrap mode with another minimum size |
| `npx -y xron-format@latest doctor` | Self-test |

The minimum size applies to wrap mode. Its default is `150` bytes. The environment variable `XRON_MIN_COMPRESS_SIZE` sets it, and `--min-size` wins over the variable.

Any other word starts the standalone server, which waits for MCP messages.

### MCP tools

Standalone inputs are limited to 10 MiB.

**`xron_compress`**

| Parameter | Type | Default | Meaning |
| :--- | :--- | :--- | :--- |
| `json_text` | string | | JSON to compress |
| `file_path` | string | | A JSON file inside the folder the server was started in. Used when `json_text` is empty |
| `level` | `"auto"`, `"1"`, `"2"`, `"3"` | `"auto"` | Compression level |
| `min_compress_size` | integer, 0 to 1048576 | `150` | With `auto`, smaller JSON is returned as JSON |

It returns the text. When that is XRON, a second item reports `original_bytes`, `compressed_bytes`, `byte_reduction_pct` and `used_xron`.

**`xron_decompress`**

| Parameter | Type | Default | Meaning |
| :--- | :--- | :--- | :--- |
| `xron_text` | string, required | | XRON, with or without the legend line |
| `pretty` | boolean | `false` | Indent the JSON |

It uses strict validation.

**`xron_analyze`**

| Parameter | Type | Meaning |
| :--- | :--- | :--- |
| `json_text` or `file_path` | string | As above |

It returns the `analyze` fields, `json_bytes`, `xron_bytes`, `byte_reduction_pct`, `recommended_level`, `will_compress` and `inline_host_fit`. The token fields follow the `analyze` notes above.

## Package entry points

| Import or command | Contents |
| :--- | :--- |
| `xron-format` | Library |
| `xron-format/langchain`, `xron-format/llamaindex`, `xron-format/vercel` | [Integrations](integrations.md), ESM only |
| `xron`, `xron-mcp`, `xron-format` | Command line, MCP server, and both (after `npm install -g`) |

`gpt-tokenizer`, `tiktoken` and `@langchain/core` are optional peer dependencies.
