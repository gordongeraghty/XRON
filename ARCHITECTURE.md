# XRON Architecture

This document describes the internal architecture of the XRON serialization library: its module structure, the 9-layer compression pipeline, data flow, key design decisions, and extension points.

---

## System Overview

XRON turns JSON-compatible data into text and back. The layers are numbered L1 to L9, but they do not run in number order. This is the order they run in:

```
stringify(value, { level: 1 | 2 | 3 })
  1. Return a bare value (null, boolean, number, string, Date, BigInt) directly
  2. Throw on circular data or data deeper than maxDepth
  3. extractSchemas                          (schema.ts)
  4. buildDictionary, Level 2+               (dictionary.ts)
  5. Write @v, @S and @D
  6. If the value is an array of objects with one shape:
       a. encodePositionalRows: one row per object, with types and $ references
                                             (positional.ts, type-encoding.ts)
       b. Level 3: deltas, then ~ repeats; write @X          (delta.ts)
       c. Level 2+: column templates; write @T               (column-template.ts)
       d. Level 3: substring dictionary; write @P            (substring-dict.ts)
       e. Write @N, then the rows (tab at Level 3, comma-space below)
     If it is an array of equal-length arrays: write @A and the rows
     Otherwise: write it inline as [a, b], {key: value} or Name(a, b)
  7. Add @C, the CRC32 of the text, after the @v line

parse(text)
  1. Scan bracket depth; return a bare value directly
  2. No @v line: read as a quoted string, JSON, plain text or key/value lines
  3. Read the headers; check @C
  4. @N table: split each row, then undo the steps in reverse:
       substrings (@P), templates (@T), repeats (~), deltas (@X),
       then $ references, types and the ?b, ?d and ?i hints
     @A array: split, undo repeats, decode the cells
     Otherwise: read the inline value
```

---

## Module Dependency Graph

```
index.ts  (public API: stringify, parse, analyze, recommend, stringifyStream, parseStream)
  |
  +-- stringify.ts  (serialization orchestrator)
  |     |
  |     +-- pipeline/schema.ts           L1: Schema extraction
  |     +-- pipeline/positional.ts       L2: Positional row encoding
  |     +-- pipeline/dictionary.ts       L3: Dictionary building
  |     +-- pipeline/type-encoding.ts    L4: Type-aware value encoding
  |     +-- pipeline/column-template.ts  L5: Column template detection
  |     +-- pipeline/substring-dict.ts   L6: Substring dictionary building
  |     +-- pipeline/delta.ts            L7: Delta and repeat encoding
  |     +-- pipeline/tokenizer-opt.ts    L8-L9: Separator reduction + alignment
  |     +-- format/header.ts          Header formatting (@v, @C, @S, @D, @X, @T, @P, @N, @A)
  |     +-- format/escape.ts          String escaping/quoting
  |
  +-- parse.ts  (deserialization orchestrator)
  |     |
  |     +-- format/header.ts             Header parsing (@v, @C, @S, @D, @X, @T, @P, @N, @A)
  |     +-- pipeline/type-encoding.ts    Reverse type decoding
  |     +-- pipeline/dictionary.ts       $ref resolution
  |     +-- pipeline/column-template.ts  @T template expansion
  |     +-- pipeline/substring-dict.ts   %N; substring expansion
  |     +-- pipeline/delta.ts            Delta/repeat decoding
  |     +-- pipeline/positional.ts       Row splitting
  |
  +-- types.ts  (shared type definitions, defaults)
  |
  +-- pipeline/adaptive.ts         Data checks behind XRON.recommend()
  |
  +-- utils/
        +-- token-counter.ts          Token counts and the token cost model
        +-- class-names.ts            Schema name generation (A, B, C, ...)
        +-- crc32.ts                  Checksum for the @C header
```

Key property: `parse.ts` undoes the steps of `stringify.ts` in reverse. The modules for dictionary, types, templates, substrings and deltas export both directions.

---

## Pipeline Layer Details

### Layer 1: Schema Extraction (`pipeline/schema.ts`)

**Purpose:** Detect repeated object shapes and assign named schemas, converting O(N * K) key overhead to O(1).

**Algorithm:**

1. **DFS shape collection** (`collectShapes`): Traverse the entire data structure depth-first. For each object with 2+ properties, compute a signature (`JSON.stringify` of the keys, in their original order). Track frequency per signature. `stringify` has already thrown on circular data by this point.

2. **Filtering**: Only shapes with 2+ properties appearing 2+ times qualify as schemas.

3. **Sorting**: Qualifying shapes are sorted by frequency (descending), then by key count (descending, as tie-breaker). The most common shape becomes schema `A`.

4. **Name assignment** (`ClassNameGenerator`): Schemas receive sequential single-letter names: A, B, C, ..., Z, A0, B0, ..., Z0, A1, .... A `guessFullName` heuristic also assigns human-readable names for Level 1 output by inspecting the sample path (e.g., `.users[0]` yields `"User"`).

5. **Nested schema detection** (`resolveNestedSchemas`): Second pass that checks whether any field in a schema consistently contains objects matching another schema. If so, the nesting relationship is recorded in `schema.nestedSchemas` (a Map from field index to nested schema name).

6. **Field type detection** (`detectFieldTypes`): Third pass that collects the JavaScript types of each field across all instances. If every value is a boolean, or a boolean or null, the field is marked `?b`. BigInt fields (`?i`) follow the same rule, and Date fields (`?d`) must hold only dates.

**Cost:** the first pass is linear in the data. The next two scan the data once per schema, so the cost is about O(S * N * K) for S schemas.

---

### Layer 2: Positional Value Streaming (`pipeline/positional.ts`)

**Purpose:** For arrays where all items share a schema, emit only the values in field-declaration order. Eliminate every key token.

**Algorithm:**

1. In `stringify.ts`, `encodeArray` checks whether all array items are objects matching the same schema (via `matchSchema`, which computes the signature and looks it up in the schema map).

2. If uniform, and the array is the top-level value, `encodeSchemaArray` calls `encodePositionalRows`, applies the Level 2 and 3 steps, writes `@X`, `@T` and `@P`, then `@N{count} {schemaName}` and the rows. Nested schema fields are written inline as `SchemaName(val1, val2)`.

3. `splitRow` is the inverse: it splits a comma- or tab-separated row into cells, respecting quotes and nested `()`, `[]` and `{}`.

**Key design decision:** Levels 1 and 2 separate values with `, ` because it is easier to read. It costs more: `, ` is two tokens in `o200k_base` and a tab is one. Level 3 uses tabs.

---

### Layer 3: Dictionary Encoding (`pipeline/dictionary.ts`)

**Purpose:** Replace repeated string values with short `$index` references.

**Algorithm:**

1. **Frequency collection** (`collectStringValues`): Recursively scan all string values in the data, building a `Map<string, number>` of value-to-frequency.

2. **Filtering**: Exclude strings shorter than `minDictValueLength` (default 2) or appearing fewer than `minDictFrequency` times (default 2).

3. **Sorting by savings potential**: Candidates are sorted by `frequency * estimateTokenSavings(value)` descending. The savings estimate is `max(0, estimatedTokenCount - refCost)`, where token count is heuristically `ceil(length / 4)` and ref cost is 1 token.

4. **Net-positive inclusion**: Under `costModel: 'chars'`, an entry is included if `totalSavings >= headerCost`. Under `'tokens'` it must save more estimated tokens than its header entry costs.

5. **Lookup creation** (`createDictLookup`): A `Map<string, string>` mapping each value to its `$index` reference string (e.g., `"Sales"` to `"$0"`).

**During encoding:** `encodePrimitive` checks `dictLookup.get(value)` before any other encoding, short-circuiting to the `$ref` if found.

**During parsing:** `isDictRef` tests for the `$N` pattern; `resolveDictRef` indexes into the parsed dictionary array.

**Constraint:** 1,024 entries by default (`maxDictSize`), 3,906 at most. References are base-62: one character for the first 62 entries, then two. `$0` costs two `o200k_base` tokens.

---

### Layer 4: Type-Aware Compact Encoding (`pipeline/type-encoding.ts`)

**Purpose:** Use the most token-efficient representation for each data type.

**Encoding rules:**

| Type | Level 1 | Level 2 | Level 3 |
|------|---------|---------|---------|
| `null` | `null` | `-` | `-` |
| Boolean in a `?b` field | `true`/`false` | `1`/`0` | `1`/`0` |
| Boolean elsewhere | `true`/`false` | `true`/`false` | `true`/`false` |
| Number | As is | As is | As is |
| BigInt | `42n` | `42n` | `42n` |
| ISO datetime | As is | `20260401T143000Z` | `20260401T143000Z` |
| Date-only text | As is | As is | As is |
| Lower-case UUID | As is | As is | `^` + up to 22 base-62 digits |
| Other text | Unquoted if safe, else quoted | Same | Same |

A Level 1 table still writes `?b` in the header.

**Boolean disambiguation:** At Level 2+, fields marked `?b` in the schema header write `1`/`0`, and the parser uses the hint to restore them. Everywhere else `true`/`false` is kept.

**Date compaction:** ISO dates like `2026-04-01T14:30:00Z` become `20260401T143000Z`: 13 `o200k_base` tokens become 7. Date-only text such as `2026-04-01` is not changed, because `20260401` would read as a number.

**UUID compression:** lower-case UUIDs are converted from 36-character hex-with-dashes to a `^`-prefixed Base62 string of approximately 22 characters. The `^` prefix disambiguates UUID values from other strings during parsing. UUIDs with capital letters stay plain text, because Base62 cannot carry their case.

**String quoting rules** (`format/escape.ts`): Strings are unquoted by default. The full list of cases that need quotes is in [FORMAT_SPEC.md](FORMAT_SPEC.md), Layer 4b.

---

### Layer 5: Column Templates (`pipeline/column-template.ts`)

**Purpose:** Eliminate repeated prefix/suffix patterns within a column's values.

**Algorithm:**

1. **Prefix/suffix detection** (`detectColumnTemplates`, Level 2+): a column is skipped if any cell is empty, null, a `$` reference, a delta or `~`. Otherwise find the prefix and suffix shared by every cell. The column qualifies if they total 4 or more characters, the saving is larger than the header, and removing them cannot change how the row splits.

2. **Template construction**: The template is expressed as `prefix{}suffix`, where `{}` marks the variable portion. For example, if all email values follow `user<N>@example.com`, the template is `user{}@example.com`.

3. **Header emission**: The `@T` header declares the column index and its template pattern:
   ```
   @T 2: user{}@example.com
   ```

4. **Value reduction**: During encoding, each value in the templated column has its prefix and suffix stripped. Only the variable part is emitted in the data row.

5. **Decoding**: The parser reads `@T` headers and stores them by column index. During row reconstruction, values in templated columns are expanded by inserting the stored value into the `{}` position of the template.

**Savings:** for 500 emails `user1@example.com` to `user500@example.com`, 16 shared characters are removed from each row and the header costs 25, a net saving of 7,975 characters.

---

### Layer 6: Substring Dictionary (`pipeline/substring-dict.ts`)

**Purpose:** Extract repeated substrings that appear across otherwise-unique values, compressing fragments rather than whole values.

**Algorithm:**

1. **Substring analysis** (`buildSubstringDictionary`): after templates, count every fragment of 6 to 50 characters across the cells. Keep those found in 3 or more cells that are safe to remove.

2. **Ranking**: by total characters saved after the reference is counted. A fragment that contains, or is contained in, a chosen one is skipped. At most 32 are kept.

3. **Net-positive filtering**: Each candidate is included only if the total character savings exceed the cost of listing it in the `@P` header line plus the `%N;` reference overhead per occurrence.

4. **Header emission**: The `@P` header lists extracted substrings:
   ```
   @P: @example.com, /api/v2/
   ```

5. **Value rewriting**: During encoding, the first matching fragment in each cell is replaced with `%N;`. Literal `%` is written `%%`.

6. **Decoding**: The parser reads `@P` headers into an array. During value reconstruction, `%N;` patterns are expanded by replacing each reference with the corresponding substring from the array.

**Key difference from `@D`:** The full-value dictionary (`@D`) replaces entire cell values with `$N` references. The substring dictionary (`@P`) replaces fragments within values with `%N;` references. Both can coexist in the same document.

---

### Layer 7: Delta + Repeat Compression (`pipeline/delta.ts`)

**Purpose:** Compress sequential numeric columns and repeated adjacent values.

**Delta encoding algorithm:**

1. **Column analysis** (`analyzeDeltaColumns`): For each column in the schema, extract all values. A column qualifies for delta encoding if:
   - Every value is a finite number, or every value is a BigInt, or every value is an ISO date of one supported shape (FORMAT_SPEC §2.11).
   - The row count meets or exceeds `deltaThreshold` (default 3).
   - Either all deltas are constant (e.g., incrementing IDs), or the average absolute delta is less than 50% of the average absolute value.
   - For numbers, adding the deltas back gives exactly the original values.

2. **Application** (`applyDeltaEncoding`): For qualifying columns, the first row retains its absolute value. Subsequent rows replace the absolute value with `+N` (positive delta) or `-N` (negative delta).

**Repeat encoding algorithm:**

1. **Application** (`applyRepeatEncoding`): Applied after delta encoding. For each non-delta column, if a cell has the same string value as the cell above it, it is replaced with `~`.

2. **Ordering matters:** Repeat encoding runs after delta encoding to avoid marking delta values as repeats. Delta columns are explicitly skipped.

**Decoding:** The parser reverses the process: `decodeRepeatRows` expands `~` markers by copying the value from the previous row, then `decodeDeltaRows` converts `+N` values back to absolutes by accumulating deltas.

---

### Layer 8: Separator Reduction (`pipeline/tokenizer-opt.ts`)

**Purpose:** Reduce per-field separator overhead by selecting the most compact delimiter.

**Algorithm:**

At Level 3, the field separator switches from `, ` (comma-space, 2 characters) to `\t` (tab, 1 character). For a 500-row dataset with 6 fields per row, this saves 2,500 characters (500 rows x 5 separators x 1 char each).

**Parser auto-detection:** The parser checks each row for a tab outside quotes and brackets. If there is one, it splits on tabs, otherwise on commas.

**Level gating:** Levels 1 and 2 retain comma-space separators for readability. Only Level 3 activates tab separators, as the priority shifts from human readability to maximum compression.

---

### Layer 9: Tokenizer Alignment (`pipeline/tokenizer-opt.ts`)

**Purpose:** Choose separators and layout characters that minimise token count for the target BPE tokenizer.

**Current implementation:**

Pre-computed `SeparatorConfig` objects for three tokenizer profiles:

| Config | o200k_base | cl100k_base |
|--------|-----------|-------------|
| Row separator | `\n` (1 token) | `\n` (1 token) |
| Field separator (L1-L2) | `, ` (2 tokens) | `, ` (2 tokens) |
| Field separator (L3) | `\t` (1 token) | `\t` (1 token) |
| Header prefix | `@` (1 token) | `@` (1 token) |
| Nested open | `(` (1 token) | `(` (1 token) |
| Nested close | `)` (1 token) | `)` (1 token) |

The three profiles hold the same values, so the option does not change the output. Token counts are from `gpt-tokenizer`. The `claude` profile is counted with `cl100k_base`, so its numbers are estimates.

**Token estimation** (`estimateTokens`): A heuristic tokenizer that walks the string character by character:
- Newlines: 1 token each.
- Space before a word: merges with the word (0 extra tokens).
- Words: `ceil(length / 5)` tokens.
- Numbers: `ceil(length / 3)` tokens.
- Punctuation: 1 token each.

**Exact counting** (`countTokensWithMode` in `utils/token-counter.ts`): tries `gpt-tokenizer`, then `tiktoken` (both optional), then the estimate. The result says `exact` or `estimated`.

**Extension hook** (`optimizeForTokenizer`): A post-processing function that currently passes through unchanged. Designed as an extension point for future tokenizer-specific optimizations such as Unicode character substitution or whitespace merging.

---

## Key Design Decisions

### 1. Pipeline ordering is deliberate

The layers must execute in a specific order:

- **Schema extraction first** (L1): All subsequent layers operate on schema-aware data. Dictionary encoding only considers values (not keys). Delta encoding operates on columns defined by the schema.
- **Positional streaming before dictionary** (L2 before L3): Values must be extracted from objects before we can count string frequencies for the dictionary.
- **Type encoding before templates** (L4 before L5): Booleans and dates are encoded to their compact forms before template and substring analysis examines the column values.
- **Column templates before substring dictionary** (L5 before L6): Templates capture whole-column prefix/suffix patterns first. The substring dictionary then operates on remaining values not covered by templates, avoiding double-compression.
- **Delta before repeat** (L7 internal ordering): Delta encoding changes numeric values to `+N` notation, which should not be confused with repeat markers. Repeat encoding explicitly skips delta columns.
- **Delta and repeat before templates and substrings:** a column that now holds `+N` or `~` is skipped by the template step.
- **Separator reduction at Level 3** (L8): Tab separators are applied after all value-level encoding is complete, as they affect the row serialization format.
- **Tokenizer alignment is pervasive** (L9): Separator selection happens at the start (`getSeparatorConfig`), and the chosen separators are used throughout all formatting. The final join uses the tokenizer-specific row separator.

### 2. Lossless round-tripping is non-negotiable

Every design choice is validated against the lossless round-trip test suite. Key mechanisms that ensure losslessness:

- **Boolean type hints** (`?b`): Without these, `1`/`0` in Level 2+ output would be ambiguous between booleans and numbers. The `?b` suffix on schema fields resolves this.
- **String quoting rules**: Values that could be misinterpreted (numbers, reserved words, values starting with special prefixes) are always quoted.
- **Cardinality guards** (`@N`): Explicitly encode array length so the parser knows exactly how many rows to consume.

### 3. Schemas match on the ordered list of keys

Schema identity is the list of keys in their original order. Two objects with the same keys in a different order get different schemas, because one schema holds one field order and sharing it would reorder the second object.

### 4. Dictionary inclusion uses net-positive economics

A dictionary entry is only included if its total savings (savings per occurrence times frequency) exceeds its header cost (tokens to list the value once in `@D`). This prevents short or infrequent values from bloating the dictionary header without providing net savings.

### 5. Heuristic token estimation as default

Exact counting needs `gpt-tokenizer` or `tiktoken`. Both are optional peer dependencies, so the package keeps zero runtime dependencies. The built-in estimate is used to choose layers and levels, and can differ from the real count.

---

## Token Savings: a Measured Example

500 employee records with `id`, `name`, `email`, `department`, `active` and `salary`, counted in `o200k_base`:

| Encoding | Tokens | Reduction |
|----------|-------:|----------:|
| Minified JSON | 15,002 | baseline |
| `level: 3` | 7,973 | 46.9% |
| `level: 'auto'` | 6,556 | 56.3% |

Run `node scripts/token-table.mjs` to reproduce it. Setup is in [docs/VERIFICATION.md](docs/VERIFICATION.md), section 8.

The reduction depends on the data. Wide tables of repeated values reach about 80% in the recorded tests, and unique text saves much less.

---

## Performance Characteristics

- **Fixed level:** time grows with the number of values. Schema checks also scan the data once per schema, so data with many different shapes takes longer.
- **`level: 'auto'`:** encodes at all three levels and keeps one, so it takes longer than any single level.
- **Compared with JSON:** `stringify` and `parse` are slower than `JSON.stringify` and `JSON.parse`, which are built into the engine.
- **Build output:** `tsup` makes the ESM and CommonJS files, and `tsc` makes the type declarations. There are no runtime dependencies.

---

## Extension Points

### Adding a New Compression Layer

To add a new pipeline layer (e.g., run-length encoding):

1. **Create the module:** Add `src/pipeline/your-layer.ts` with:
   - An analysis/detection function (determines if the optimization applies).
   - An encoding function (transforms data during stringify).
   - A decoding function (reverses the transformation during parse).

2. **Integrate into stringify:** In `stringify.ts`, call your encoding function at the appropriate point in the pipeline. If it operates on positional rows, insert it in `encodeSchemaArray` between the existing delta/repeat encoding steps.

3. **Integrate into parse:** In `parse.ts`, call your decoding function at the corresponding reverse point in `decodeSchemaRows`.

4. **Level gating:** Gate the layer behind a level check (e.g., `if (level >= 3)`). More aggressive optimizations should require higher levels.

5. **Test:** Add round-trip tests in `tests/format/integration/roundtrip.test.ts`, and add the shape to `tests/format/lossless-property.test.ts`.

### Adding a New Tokenizer Profile

1. In `pipeline/tokenizer-opt.ts`, add a new entry to the `SEPARATOR_CONFIGS` record and the `TokenizerProfile` union in `types.ts`.

2. If the new tokenizer has different optimal separators (e.g., a tokenizer where tab is cheaper than comma-space), update the config accordingly.

3. Add tokenizer-specific post-processing in `optimizeForTokenizer` if needed.

### Adding New Type Encodings

1. In `pipeline/type-encoding.ts`, add detection and encoding logic in `encodeTypedValue`.

2. Add the reverse decoding logic in `decodeTypedValue`.

3. Ensure the new encoding is unambiguous: it must not collide with existing value patterns (numbers, dict refs, delta notation, repeat markers).

4. If the encoding requires a new prefix character, add it to the quoting rules in `format/escape.ts` so that string values starting with that character are properly quoted.

---

## BPE Tokenizer Alignment Strategy

The core insight behind Layer 9 is that BPE tokenizers have a fixed vocabulary of token patterns learned from training data. Choosing format characters that align with common single-token patterns in these vocabularies minimizes the per-character token cost.

**Analysis of major tokenizers:**

The `o200k_base` and `cl100k_base` tokenizers share these properties:
- `\n` is always a single token.
- `@` is a single token.
- `(` and `)` are each single tokens.
- Bare English words preceded by a space are typically single tokens (` Alice` = 1 token).
- Unquoted numbers are ~1 token per 1-3 digits.

**What XRON avoids:**
- JSON quotes. XRON leaves most text unquoted.
- JSON colons (`:`) paired with keys consume tokens. XRON eliminates them via positional encoding.
- JSON braces (`{`, `}`) around every object. XRON uses one schema definition for all objects of that shape.

**Future optimization:** The `optimizeForTokenizer` post-processing hook is designed for advanced tokenizer-specific optimizations that go beyond separator selection, such as:
- Substituting multi-byte characters that happen to be single tokens in a specific vocabulary.
- Merging whitespace patterns to align with BPE merge boundaries.

---

## Automatic Level Selection

With `level: 'auto'`, `stringify`:

1. Returns raw JSON if it is smaller than `minCompressSize` bytes (default `0`, so this is off).
2. Encodes the value at Levels 1, 2 and 3 with `costModel: 'tokens'`.
3. Scores each result, and raw JSON, with the built-in token estimate.
4. Returns the lowest. On a tie, the shorter text wins, and raw JSON wins if the length is the same too.

Data that holds a BigInt never falls back to raw JSON, because JSON cannot store one.
Real token counts can differ from the estimate, so `auto` can return text that costs more tokens than JSON.
The level does not depend on payload size alone.

`XRON.recommend()` is separate. It uses the quick checks in `pipeline/adaptive.ts` to suggest a level and give reasons, without encoding. It can suggest a different level from the one `auto` uses.

The same data and options always give the same output. `parse` reads both XRON and the raw JSON fallback.

### What does not round-trip

- Keys named `__proto__`, `constructor` and `prototype` are dropped by `parse`.
- In a table, a field that is `undefined` comes back as `null`.

---

## Measured Size by Level

The generator in `tests/format/benchmarks/token-count.test.ts`, 100 rows of 6 fields:

| Encoding | Characters | Reduction | `o200k_base` tokens | Reduction |
|----------|-----------:|----------:|--------------------:|----------:|
| Minified JSON | 11,041 | baseline | 3,002 | baseline |
| Level 1 | 5,725 | 48.1% | 1,935 | 35.5% |
| Level 2 | 2,685 | 75.7% | 1,843 | 38.6% |
| Level 3 | 2,151 | 80.5% | 1,652 | 45.0% |
| `auto` | 2,626 | 76.2% | 1,354 | 54.9% |

Characters fall much faster than tokens, because a short reference such as `$0` can cost more tokens than the word it replaces. `auto` uses a token cost model, so it writes more characters than Level 3 and fewer tokens.
