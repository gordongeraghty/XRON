![XRON](https://img.shields.io/badge/XRON-Lossless%20Compression-ff6600?style=flat-square&logo=data:image/svg+xml;base64,)

# PR: Add XRON Output Parser & Document Compressor for LangChain

## Summary

This PR adds first-class XRON support to LangChain via two new components:

- **`XRONOutputParser`** — parses XRON-formatted LLM responses back into structured JavaScript objects
- **`XRONDocumentCompressor`** — compresses retrieved document arrays into compact XRON format before prompt injection

## Why XRON?

XRON is a lossless JSON compression format purpose-built for LLM context windows. It eliminates JSON's structural overhead (repeated keys, quotes, braces) while keeping JSON values exact, including `BigInt` and `null`.

**Lossless round trip** — XRON is an algorithmic encoder, not an LLM summariser. It never drops, approximates, or fabricates data. `XRON.parse(XRON.stringify(data))` gives back the same JSON data.

### Token Reduction Benchmarks (BPE o200k_base)

500-row employee dataset: 17,502 -> 6,205 tokens (64.5% fewer, `o200k_base`). See BENCHMARKS.md. Savings depend on your data.

### Format Comparison (100-row, 7-field dataset)

| Format | Characters | vs JSON |
|--------|----------:|--------:|
| JSON (minified) | 13,569 | baseline |
| YAML | 13,467 | -1% |
| **XRON Level 3** | **2,714** | **-80%** |

## How It Works

XRON applies a 9-layer compression pipeline (schema extraction, positional streaming, dictionary encoding, type-aware encoding, column templates, substring dictionaries, delta compression, separator reduction, tokeniser alignment). The result is strictly lossless: `XRON.parse(XRON.stringify(data))` gives back the same JSON data.

## Usage

```typescript
import { XRONOutputParser, XRONDocumentCompressor } from 'xron-langchain';

// Output Parser — parse XRON responses from LLMs
const parser = new XRONOutputParser();
const result = await parser.parse(llmResponse);

// Document Compressor — compress RAG retrieval results
const compressor = new XRONDocumentCompressor();
const compressed = await compressor.compressDocuments(docs, query);
// Can fit more context per query; the gain depends on your data
```

## Tests

- 5 unit tests covering parse, code-fence stripping, format instructions, and document compression round-trips
- All tests pass with `vitest run`

## Links

- **npm**: [xron-format](https://www.npmjs.com/package/xron-format)
- **Repository**: [github.com/gordongeraghty/XRON](https://github.com/gordongeraghty/XRON)
- **Live Playground**: [xron.vercel.app](https://xron.vercel.app)
- **Benchmarks**: [BENCHMARKS.md](https://github.com/gordongeraghty/XRON/blob/master/BENCHMARKS.md)
- **Format Specification**: [FORMAT_SPEC.md](https://github.com/gordongeraghty/XRON/blob/master/FORMAT_SPEC.md)
