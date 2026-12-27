# Changelog

## xron-format 0.7.2 (2026-12-28)

### Security
Update if you use the MCP server or `--wrap`, or if you decode XRON text that comes from someone else.
- On Windows, the `file_path` check of `xron_compress` and `xron_analyze` could be passed with another spelling of a blocked file name, such as `.env::$DATA` or a short 8.3 name. The check now uses the name on disk, and refuses a named stream of a file.
- The error for a `file_path` that is not JSON quoted the start of the file. It no longer does.
- `maxDepth` did not apply to indented text, to JSON written over several lines, or to nesting that appears only when `@P` and `@T` are expanded. It now applies to every kind of nesting.
- `xron_decompress` refuses a document that would decode to more than 100 million characters, and an XRON document without a valid `@C` line.
- Crafted documents and tool replies, some of them very small, could keep `parse`, the MCP server or `--wrap` busy for a very long time, use gigabytes of memory, or stop the process. The ones we found are now refused or handled quickly, and an error in one reply no longer stops the server.
- On Windows, `--wrap npx` could run a file named `npx.cmd` from the current folder. It no longer looks there for `npx`, `npm`, `pnpm`, `yarn` or `bunx`.
- In strict mode, `parse` throws on a malformed or second `@C` line, on a second `@T` line for a column, and on a `@T` or `@X` column number that the table does not have.

### Fixed
- **Long numbers changed with no error** in `--wrap`, `xron_compress` and `xron compress`. For example, `1234567890123456789` came back as `1234567890123456800`. Some decimals with more than 15 digits, such as exact money amounts, changed too. JavaScript cannot keep such numbers, so replies and files that hold one are now passed on as plain JSON. Numbers written as text were never affected.
- Columns and keys named `constructor`, `prototype` and `__proto__` were lost with no error. They are now kept.
- Valid data with many brackets in its text, such as 70 comments holding `:(`, made `parse` throw "Maximum parsing depth exceeded".
- `--wrap` on Windows: arguments with spaces, `&`, `%`, quotation marks and similar characters now reach `npx`, `npm`, `pnpm`, `yarn`, `bunx`, `.cmd` and `.bat` commands unchanged.
- `--wrap`: apps that check output schemas refused compressed replies.
- On macOS and Linux, a large last reply could be cut off when the wrapped server stopped or the app closed the connection.
- Level 3 and `auto` were slow, and could use gigabytes of memory, on large tables with long text. In one test, 5,000 rows of 100 characters took 0.5 seconds instead of 16. Two long, nearly identical texts, or many different object shapes, were also very slow.
- Tables of more than about 100,000 rows failed at levels 1 to 3, and came back as plain JSON from `auto`.
- Text that holds the characters `PCNT` between two null characters could come back as `%` at level 3.

### Changed
- `parse` can now return an object with its own `__proto__` key, as `JSON.parse` does. If you deep-merge data from someone else, filter that key first.
- `--wrap` removes `outputSchema` from the tool list, and removes `structuredContent` from a reply only when the compressed text holds the same data.
- `--wrap` on Windows removes a single pair of quotation marks around an argument, because the 0.7.1 guide said to add one.
- `--wrap` passes on text over 10 MB unchanged, and forwards a message exactly as it came if it has nothing to compress.
- At levels 1, 2 and 3, `xron_compress` and `xron compress` give an error for JSON that holds a number JavaScript cannot keep. With `auto` they return the JSON.
- Large tables with a great deal of text can compress slightly differently at level 3 and `auto`. They still decode to the same data.

## xron-format 0.7.1 (2026-12-25)

### Fixed
These were fixed after the v0.7.0 GitHub tag and before the npm release (0.4.1 has most of these faults too).
- UUIDs with capital letters came back in lower case at level 3; only lower-case UUIDs are now compacted.
- A header line or nested object holding U+2028 or U+2029 was not recognised, so values came back as `$n` references or raw text.
- A line break in a column name corrupted the table.
- Impossible dates and times (`2026-02-31`, `24:00:00`, month 13) came back changed.
- At level 1, a nested object under a key such as `user_info` or `1st` came back as text.
- A column template on the first column could leave rows starting with `@`, and those rows were lost.
- A BigInt field in a nested object made `parse` throw.
- Columns could be lost or changed for nested text with commas or "+", Windows folders, emoji and other repeated text at the start or end of a column.
- At level 3 (and `auto`), shortening repeated text could break a row or change text holding `%`, and number deltas could lose a small value beside a very large one.
- Objects under one-letter keys came back as nulls, keys holding commas could take another object's fields, `%` after `$` or `+` could change, and a column mixing BigInt and Number lost the BigInt type.
- MCP messages that hold U+2028 or U+2029 no longer break.

## xron-format 0.7.0 (2026-12-23)

### Added
- Opt-in `@X-10m` anchored monotonic-integer delta mode (`deltaAnchorInterval`, `deltaMonotonicIntegersOnly`) with deterministic `7,800 B` / `8,800 B` lossless row-limit tests (`tests/mcp/v070-anchored-deltas-and-host-limits.test.ts`). Default promotion remains `UNVERIFIED_HYPOTHESIS` until the 100–1,000 row trace-replay non-inferiority gate passes.
- Verified Q1 2027 MCP host-limit constants in `src/mcp/tools.ts` (`HOST_LIMITS.bare_hosts_safe_bytes: 9500`, `HOST_LIMITS.context_mode_safe_bytes: 4000`, `HOST_LIMITS.vscode_copilot_v1146_bytes: 20480`, preserving `7800` / `8800`), `CLAUDE_MAX_RESULT_SIZE_CHARS = 200000` advertised via `_meta['anthropic/maxResultSizeChars']` on `xron_decompress`, and `hasLongLineOverLimit(text, 1900)` guarding VS Code `read_file`'s 2,000-character silent line cut (`microsoft/vscode#352243`).

### Changed
- Updated `README.md` with Q1 2027 verified MCP host caps (VS Code v1.146.0+ `20,480 B`, Codex CLI `10,000 B`, Antigravity `10,240 B`, Copilot CLI v1.0.9+ `30 KB`, Claude Code `50,000 chars / 25,000 tok` + `_meta`, and `mksglu/context-mode` `4,096 B`) and dual-tier payload targets (`9,500 B` / `4,000 B` / `<1,900` chars).

## xron-format 0.6.0 (Unified Single Package)

### Changed
- **Consolidated 6 workspace packages into 1 zero-dependency package (`xron-format`):** Merged core format, CLI (`xron`), dual-mode MCP server & `--wrap` proxy (`xron-mcp` / `npx -y xron-format@latest`), agent skill (`skills/xron/SKILL.md`), and framework integrations (`xron-format/langchain`, `xron-format/llamaindex`, `xron-format/vercel`) into a single root package with `"dependencies": {}`.
- **Playground upgraded to `v0.6.0`:** Added 120-row BigQuery/Ads MCP Spill Demo preset, updated `Spec` page with `@C`/`@X`/`@T`/`@P`/`~` and subpath imports, and updated `/mcp-config` builder to emit unified `npx -y xron-format@latest` configs.

## xron-format 0.5.0 / xron-mcp 0.3.0 / xron-cli 0.4.0

### Added
- **Zero-dependency BPE token-cost model (`costModel: 'tokens' | 'chars'`):** `level: 'auto'` now scores levels 1, 2, and 3 under BPE token awareness across `@D`, `@X`, and `@P`, preventing net-negative substitutions on 1-token words and short integers while preserving `costModel: 'chars'` compatibility for fixed-level callers.
- **Exact tokeniser mode reporting in `XRON.analyze()`:** Dynamically attempts `gpt-tokenizer` (`o200k_base` / `cl100k_base`) and `tiktoken`, returning `tokenMode: 'exact' | 'estimated'`.
- **Zero-dep dual-mode `xron-mcp v0.3.0`:** Replaced `@modelcontextprotocol/sdk` with pure Node.js 20+ `stdio` JSON-RPC 2.0 (zero third-party runtime dependencies). Supports Standalone Mode (`xron_compress`, `xron_decompress`, `xron_analyze` with read-only annotations and workspace path-traversal airlock) and `--wrap` Proxy Mode (`minCompressSize: 150`, `isError` pass-through, no `FORMAT_HINT` on small or raw-JSON fallbacks).
- **Ecosystem manifests & discovery:** Added `server.json` (`io.github.gordongeraghty/xron-mcp`), `glama.json`, root `Dockerfile`, `.claude-plugin/*`, `plugin.json`, `mcp_config.json`, `llms.txt`, `robots.txt` (`Allow: /`), and GitHub Pages deployment for `site/`.
- **UI, UX & documentation polish:** Added `xron-mcp doctor` 15-second self-test, upgraded the Playground with a 4-card KPI strip (including live 8-10 KiB MCP inline fit status) and an interactive `/mcp-config` builder, added `docs/{quick-start,mcp-guide,troubleshooting}.md`, and introduced a flat Swiss-geometric brand mark with adaptive dark/light SVGs in `README.md`.

### Fixed
- `XRON.stringify(data, { level: 'auto', minCompressSize })` now enforces `minCompressSize` when JSON fallback is lossless (`!containsBigInt(data)`).
- `XRON.analyze()` now parses `@D:` quoted commas via `parseDictHeader()` and `@X:` delta columns via `parseDeltaColumnsHeader()`.
- `xron-cli` now reads its version dynamically from `package.json`, adds `--level` and `--min-size`, and reports `exact` vs `estimated` token modes honestly.
- `SECURITY.md` default `maxDepth` aligned to `64`.
- Cleared all 21 `npm audit` vulnerabilities across root and `site/`.

## xron-format 0.4.0

Fixes thirty-three silent data-corruption bugs. Every one returned wrong data
without throwing. Anything encoded with 0.3.0 or earlier should be re-encoded
and re-verified.

This is a **breaking wire-format change** — see *Format changes* below. It is a
minor version rather than a patch for that reason: `^0.3.x` consumers will not
pick it up automatically, and should upgrade deliberately.

Contrary to earlier belief, **Level 1 was also affected** (see the colon and
BigInt entries).

### Verification

Round-trip identity `parse(stringify(x)) === x` measured over randomised
payloads across all four levels:

| | Failures |
|---|---|
| 0.3.0 | 2,673 / 4,800 (55.7%) |
| 0.4.0 | 0 / 72,000 own fuzzer; independent fuzzer found 4 further classes, now fixed |

No failures remain. See [docs/VERIFICATION.md](docs/VERIFICATION.md).

### Fixed — temporal

- **Dictionary references past 62 entries were misread as decimal.**
  `resolveDictRef()` tried decimal before base-62, so a two-character base-62
  reference made only of digits (`$00`, `$10`) resolved to `0`, `10` instead of
  `62`, `72`. Any dataset with more than 62 distinct repeated strings returned
  the wrong string. *Levels 2, 3.*
- **`toISOString()` output decoded to the literal string `"NaNs"`.** The
  compact-date pattern made no provision for fractional seconds, so the most
  common timestamp format in JavaScript parsed to `NaN`. *Level 3.*
- **Fractional seconds of any width other than three digits were lost**, via a
  fixed-width `.replace(/\.\d{3}/, '')` in the decoder. *Level 3.*
- **UTC offsets were destroyed.** `compactDate()` stripped every `-`, including
  the offset sign. *Levels 2, 3.*
- **Offsets written without a colon were rewritten with one.** `+05:30` and
  `+0530` compact identically, so colon-less offsets are no longer compacted.
  *Levels 2, 3.*
- **Date-only columns came back as full ISO datetimes.** Dictionary substitution
  runs before temporal delta, so the delta layer anchored on `$0`. *Level 3.*
- **A column mixing date-only and datetime values silently dropped the time.**
  *Level 3.*
- **`XRON.parse()` could throw `RangeError: Invalid time value`** — one bad
  column took down the whole document. It now degrades instead.

### Fixed — structural

- **A string containing `"` broke row splitting.** `needsQuoting` only matched
  an already-fully-quoted value, so an interior quote went out raw and flipped
  the parser's quote state machine, desynchronising every later field in the
  row. This was the single largest source of corruption, and the cause of the
  `Cannot read properties of undefined` crash. *All levels.*
- **A bare top-level string containing a colon parsed as a key/value pair.**
  `XRON.stringify("a:b")` returned `{"a":"b"}`. *All levels, including 1.*
- **An object key containing a colon split at that colon.** *Levels 1–3.*
- **Column templates stripped the delimiters the row splitter depends on**, and
  could leave a residual with significant leading whitespace that the splitter
  then trimmed away (`"has space 17"` → `"has space17"`). *Level 2.*
- **The substring dictionary lifted unbalanced brackets out of cells**, hiding
  them from the splitter, and stored values whose leading/trailing spaces its
  own comma-separated header could not represent. *Level 3.*

### Fixed — type fidelity

- **A literal negative number was accumulated onto the previous row.** The
  decoder inferred delta columns from cell text, independently of what the
  encoder decided, so a plain `-5` in a non-delta column was treated as a delta.
  Needed no dates at all. *Levels 3, auto.*
- **Booleans decoded as the numbers 1 and 0** wherever no `?b` schema hint was
  available — mixed columns, anonymous `@A` arrays, nested objects.
- **BigInt and Number were indistinguishable.** `BigInt(42)` came back as the
  number `42`; the number `1e20` came back as a BigInt, because the decoder
  guessed by digit count.
- **A plain 8-digit integer decoded as a date string.** `{n: 20260101}` returned
  `{n: "2026-01-01"}`.
- **Dates outside 1900–2100 were never expanded back**, due to a hardcoded range.
- **Type hints were promoted too eagerly on mixed columns**: `boolean + number`
  was hinted boolean (so `385.005` became `true`), and `bigint + array` was
  hinted bigint (so the decoder ran `BigInt("[1]")` and threw).

### Format changes

All are on the wire and intentional. There is no format-version field — `@v`
encodes the compression level, not a version — so these are signalled by the
package version only.

- **BigInt values carry a trailing `n`**, matching the JS literal spelling
  (`42n`). Without it a BigInt and a Number are the same bytes.
- **Date-only values are no longer compacted.** `2026-04-01` stays as written; a
  bare `20260401` is indistinguishable from an integer. Datetimes still compact.
- **A new `@X` header records which columns are delta-encoded**, so the decoder
  never infers it. `@X:` with an empty list means "none", distinguishing an
  encoder decision from an absent header.
- **Booleans are only written as `1`/`0` where a `?b` hint will exist** to decode
  them; elsewhere they stay `true`/`false`.
- **Strings containing `"`, and keys or bare strings containing `:`, are
  quoted.** Byte-identical for values that contain neither.

**Reading old documents:** a 0.3.x document containing a compacted date-only
value (`20260401`) will decode as the integer `20260401` under 0.4.0. The
information to distinguish them was never in the bytes. Re-encode rather than
mixing versions.

### Compression impact

Measured against 0.3.0 on 500-row payloads (see [BENCHMARKS.md](BENCHMARKS.md)):

- Data without timestamps: within 0.2%.
- Timestamp columns that now compress correctly: +10% to +18% at Level 3.
- Columns with UTC offsets or mixed date shapes: **20–25% smaller**, because the
  previous delta output for them was both broken and bloated.
- Reduction against JSON with `auto` still measures 64–79%.

### Added

- `packages/format/tests/lossless-property.test.ts` — the round-trip identity run
  over a boundary-focused corpus at levels 1, 2, 3 and `auto`: dictionaries
  either side of 62 entries, fractional seconds of 0/1/2/3/6 digits, offsets of
  both signs, DST crossings, mixed date/datetime columns, nulls, non-monotonic
  and pre-1970 dates, epoch crossings, leap days, values colliding with the
  encoder's own notation (`$0`, `+5s`, `~`), literal negatives, BigInt/Number
  boundaries, nested objects and 2D boolean arrays. Suite total: 314 → 557.
- `LICENSE` in the `xron-format` package directory. It was listed in `files` but
  did not exist, so published tarballs shipped without licence text.

### Also fixed

- **An empty column-template residual at a row edge corrupted the row.** A
  template prefix that consumed a value entirely left an empty residual; in the
  first or last column that put the field separator at the line edge, where the
  decoder's row-collection `.trim()` ate it and the row split into too few
  cells. *Level 3.*
- **The checksum was verified against a trimmed document.** `parse()` passed a
  trimmed string to the verifier while the encoder had hashed the untrimmed
  payload, so any document ending in a meaningful field separator reported a
  spurious mismatch. Decode-only; no wire change.

## xron-cli 0.3.0

- Requires `xron-format@^0.4.0` (was `*`, which allowed any future major).

## xron-mcp 0.2.0

- Requires `xron-format@^0.4.0` (was `*`, which allowed any future major).
