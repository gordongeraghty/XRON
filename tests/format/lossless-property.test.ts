import { describe, it, expect } from 'vitest';
import { XRON } from '../../src/index.js';

/**
 * Round-trip identity property.
 *
 * XRON's central claim is that parse(stringify(x)) === x. That is one property,
 * so it is tested as one: every payload in the corpus below is round-tripped at
 * every level. A point test per bug would let the next variation through; this
 * will not.
 *
 * The corpus sits deliberately on the boundaries where encoders break, because
 * a test written from a known bug only ever catches the bug you already knew
 * about.
 */

const LEVELS = [1, 2, 3, 'auto'] as const

/**
 * Comparison that survives BigInt. Plain JSON.stringify throws on a BigInt,
 * which would fail a payload on the harness rather than on the format.
 */
const stable = (value: unknown): string =>
  JSON.stringify(value, (_k, v) => (typeof v === 'bigint' ? `${v.toString()}n` : v))

const rows = <T>(n: number, fn: (i: number) => T): T[] =>
  Array.from({ length: n }, (_, i) => fn(i))

const dayOf = (i: number) => String((i % 28) + 1).padStart(2, '0')

const GREEK = ['alpha', 'beta', 'gamma', 'delta', 'omega']

const corpus: Record<string, unknown> = {
  // ── Dictionary references either side of the base-62 boundary ─────────
  'dict/120 distinct repeated strings': (() => {
    const words = rows(120, i => `longtoken_${String(i).padStart(3, '0')}`)
    return rows(360, i => ({ n: i + 1, tag: words[i % 120] }))
  })(),
  'dict/61 entries (below boundary)': (() => {
    const words = rows(61, i => `longtoken_${String(i).padStart(3, '0')}`)
    return rows(244, i => ({ n: i + 1, tag: words[i % 61] }))
  })(),
  'dict/62 entries (at boundary)': (() => {
    const words = rows(62, i => `longtoken_${String(i).padStart(3, '0')}`)
    return rows(248, i => ({ n: i + 1, tag: words[i % 62] }))
  })(),
  'dict/63 entries (first two-char ref)': (() => {
    const words = rows(63, i => `longtoken_${String(i).padStart(3, '0')}`)
    return rows(252, i => ({ n: i + 1, tag: words[i % 63] }))
  })(),
  'dict/200 entries (deep two-char refs)': (() => {
    const words = rows(200, i => `repeated_value_${String(i).padStart(3, '0')}`)
    return rows(600, i => ({ n: i + 1, tag: words[i % 200] }))
  })(),

  // ── Fractional seconds of every width ─────────────────────────────────
  'frac/0 digits': rows(6, i => ({ n: i + 1, ts: `2026-06-0${i + 1}T09:30:00Z` })),
  'frac/2 digits': rows(5, i => ({ n: i + 1, ts: `2026-06-0${i + 1}T09:30:00.00Z` })),
  'frac/3 digits (toISOString)': rows(6, i => ({
    n: i + 1,
    ts: new Date(Date.UTC(2026, 5, 1) + i * 3600000).toISOString(),
  })),
  'frac/6 digits': rows(5, i => ({ n: i + 1, ts: `2026-06-0${i + 1}T09:30:00.123456Z` })),
  'frac/3 digits over delta threshold': rows(40, i => ({
    n: i + 1,
    ts: new Date(Date.UTC(2026, 5, 1) + i * 3600000).toISOString(),
  })),
  'edge/fraction of 1 digit': rows(40, i => ({ n: i + 1, ts: `2026-06-${dayOf(i)}T00:00:00.5Z` })),
  'edge/fraction with trailing zeros': rows(40, i => ({ n: i + 1, ts: `2026-06-${dayOf(i)}T00:00:00.100Z` })),

  // ── Timezone offsets, both signs, DST, and colon-less form ────────────
  'tz/negative offset': rows(5, i => ({ n: i + 1, ts: `2026-03-0${i + 4}T06:30:00-05:00` })),
  'tz/positive offset': rows(5, i => ({ n: i + 1, ts: `2026-03-0${i + 4}T06:30:00+05:00` })),
  'tz/DST crossing': [
    { n: 1, ts: '2026-03-07T06:30:00-05:00' },
    { n: 2, ts: '2026-03-08T06:30:00-05:00' },
    { n: 3, ts: '2026-03-09T06:30:00-04:00' },
    { n: 4, ts: '2026-03-10T06:30:00-04:00' },
  ],
  'tz/negative offset over delta threshold': rows(40, i => ({
    n: i + 1,
    ts: `2026-03-${dayOf(i)}T06:30:00-05:00`,
  })),
  // "+0530" and "+05:30" compact to the same bytes, so the colon-less form
  // must not be compacted at all.
  'tz/offset written without a colon': rows(40, i => ({
    n: i + 1,
    ts: `2026-06-${dayOf(i)}T14:30:00+0530`,
  })),
  'tz/extreme offsets': [
    { n: 1, ts: '2026-06-01T14:30:00+14:00' },
    { n: 2, ts: '2026-06-02T14:30:00-12:00' },
    { n: 3, ts: '2026-06-03T14:30:00+00:00' },
  ],
  'tz/mixed offsets and Z': [
    { n: 1, ts: '2026-03-07T06:30:00Z' },
    { n: 2, ts: '2026-03-08T06:30:00-05:00' },
    { n: 3, ts: '2026-03-09T06:30:00+02:00' },
    { n: 4, ts: '2026-03-10T06:30:00Z' },
  ],

  // ── Date-only columns either side of the delta threshold ──────────────
  'dateonly/30 rows': rows(30, i => ({ n: i + 1, ts: `2026-06-${dayOf(i)}` })),
  'dateonly/31 rows': rows(31, i => ({ n: i + 1, ts: `2026-06-${dayOf(i)}` })),
  'dateonly/60 rows': rows(60, i => ({ n: i + 1, ts: `2026-06-${dayOf(i)}` })),
  // Date-only anchor forced behind a letter-based dictionary ref: the shape
  // that made decodeDeltaRows build a Date from NaN.
  'dateonly/anchor behind a letter dict ref': rows(40, i => ({
    n: i + 1,
    ts: `2026-06-${dayOf(i)}`,
    a: `padding_alpha_${i % 12}`,
    b: `padding_beta_${i % 12}`,
    c: `padding_gamma_${i % 12}`,
  })),

  // ── Columns mixing date-only with datetime ────────────────────────────
  'mixed/date-only and datetime': [
    { n: 1, ts: '2026-06-01' },
    { n: 2, ts: '2026-06-02T14:45:00Z' },
    { n: 3, ts: '2026-06-03' },
    { n: 4, ts: '2026-06-04T08:15:00Z' },
  ],
  'mixed/date-only and datetime over threshold': rows(40, i => ({
    n: i + 1,
    ts: i % 2 === 0 ? `2026-06-${dayOf(i)}` : `2026-06-${dayOf(i)}T14:45:00Z`,
  })),
  'mixed/varying fractional widths': [
    { n: 1, ts: '2026-06-01T00:00:00Z' },
    { n: 2, ts: '2026-06-02T00:00:00.5Z' },
    { n: 3, ts: '2026-06-03T00:00:00.25Z' },
    { n: 4, ts: '2026-06-04T00:00:00.125Z' },
  ],

  // ── Temporal edge cases ───────────────────────────────────────────────
  'edge/nulls in a date column': rows(40, i => ({
    n: i + 1,
    ts: i % 7 === 0 ? null : `2026-06-${dayOf(i)}`,
  })),
  'edge/non-monotonic dates': rows(40, i => ({ n: i + 1, ts: `2026-06-${dayOf((i * 17) % 28)}` })),
  'edge/pre-1970 dates': rows(40, i => ({ n: i + 1, ts: `1962-06-${dayOf(i)}` })),
  'edge/pre-1970 datetimes': rows(40, i => ({ n: i + 1, ts: `1962-06-${dayOf(i)}T06:30:00Z` })),
  'edge/crossing the epoch': rows(40, i => ({
    n: i + 1,
    ts: new Date(Date.UTC(1969, 11, 20) + i * 86400000).toISOString(),
  })),
  'edge/identical repeated dates': rows(40, i => ({ n: i + 1, ts: '2026-06-01T00:00:00.000Z' })),
  'edge/single row': [{ n: 1, ts: '2026-06-01T00:00:00.000Z' }],
  'edge/leap day': rows(40, i => ({ n: i + 1, ts: i === 0 ? '2028-02-29' : `2028-03-${dayOf(i)}` })),
  'edge/date before the old 1900 clamp': { when: '0001-01-01T00:00:00Z' },
  'edge/date after the old 2100 clamp': { when: '9999-12-31T23:59:59Z' },

  // ── Values that collide with the parser's own delimiters ──────────────
  'delimiter/string containing a colon': 'a:b',
  'delimiter/timestamp as a bare top-level string': '2016-12-31T23:59:60Z',
  'delimiter/object key containing a colon': { '2026-01-01T00:00:00Z': 'value-here', other: 'x' },
  'delimiter/keys and values both containing colons': rows(20, i => ({
    [`key:${i}`]: `value:${i}`,
    plain: `http://example.com/${i}`,
  })),
  'delimiter/string containing a double quote': rows(20, i => ({ n: i, v: `has"quote${i % 5}` })),
  'delimiter/string containing a comma': rows(20, i => ({ n: i, v: `a,b,c ${i % 5}` })),
  'edge/value that looks like a delta': rows(40, i => ({ n: i + 1, ts: `2026-06-${dayOf(i)}`, x: '+5s' })),
  'edge/value that looks like a dict ref': rows(70, i => ({
    n: i + 1,
    tag: i === 0 ? '$0' : `repeated_string_${i % 65}`,
  })),
  'edge/value that looks like a repeat marker': rows(40, i => ({ n: i + 1, x: '~' })),

  // ── Literal signed numbers that look like delta notation ──────────────
  'numeric/literal negative in a non-delta column': [
    { id: 1, val: 1000000 },
    { id: 2, val: -5 },
    { id: 3, val: 2000000 },
  ],
  'numeric/negatives scattered through a wide-range column': rows(40, i => ({
    n: i + 1,
    val: i % 5 === 0 ? -(i + 1) : (i + 1) * 100000,
  })),
  'numeric/all-negative column': rows(40, i => ({ n: i + 1, val: -(i * 37 + 1) })),
  'numeric/bigint with a literal negative': [
    { id: 1, val: 1000000n },
    { id: 2, val: -5n },
    { id: 3, val: 2000000n },
  ],
  'numeric/bigint mixed with other types': [{ v: 123n }, { v: 'plain' }, { v: 7 }],
  'numeric/floats of wildly different magnitudes': [{ v: 1e20 }, { v: 5 }, { v: 1e20 }],
  'numeric/mixed magnitude floats': [{ v: 1e16 }, { v: 1.5 }, { v: 2e16 }, { v: 2.5 }],

  // ── Integers that look like dates ─────────────────────────────────────
  'numeric/8-digit integer in a date-like range': { n: 20260101 },
  'numeric/8-digit integer column': [
    { a: 20260101, b: 1 },
    { a: 20260102, b: 2 },
    { a: 20260103, b: 3 },
  ],
  'numeric/8-digit integers over the delta threshold': rows(40, i => ({ n: i + 1, code: 20260101 + i })),

  // ── Nested structures, whose delimiters the row splitter depends on ───
  'nested/objects with shared shapes': rows(40, i => ({
    date: `2026-01-${dayOf(i)}`,
    location: { city: ['New York', 'London', 'Tokyo'][i % 3], country: 'US', lat: 40.71, lon: -74 },
    temperature: { min: 10, max: 20, avg: 15, unit: 'celsius' },
    humidity: 50,
    conditions: ['sunny', 'cloudy', 'rainy'][i % 3],
  })),
  'nested/objects plus arrays': rows(40, i => ({
    id: `PROD-${String(i + 1).padStart(4, '0')}`,
    tags: ['new', 'featured'],
    specs: { weight: '0.5kg', dimensions: '10x5x3cm' },
    rating: { average: 3.5, count: 10 },
  })),
  'nested/values containing the separator': rows(40, i => ({
    n: i + 1,
    note: `first, second, third #${i % 7}`,
  })),
  // The column-template layer used to strip the B(...) wrapper off these,
  // exposing the inner comma at depth 0 and re-splitting the row.
  'nested/varying nested object': rows(6, i => ({ loc: { city: `city${i}`, code: `c${i}` }, n: i })),
  'nested/varying nested object over threshold': rows(40, i => ({
    loc: { city: `city${i}`, code: `c${i}`, region: `r${i % 5}` },
    n: i,
  })),
  'nested/booleans without a type hint': rows(20, i => ({
    mixed: i % 3 === 0 ? true : i % 3 === 1 ? 'text' : 7,
    flag: i % 2 === 0,
  })),
  'nested/2D boolean array': [
    [true, false, true],
    [false, true, false],
  ],

  // ── Column templates that would empty a cell at a row edge ────────────
  // A template whose prefix consumes the whole value leaves an empty residual.
  // In the first or last column that puts the field separator at the very edge
  // of the line, and the decoder collects rows with line.trim(), which eats it.
  'template/empty residual in the first column': [
    { f0: 'has space 1', f1: null },
    { f0: 'has space 19', f1: 1 },
  ],
  'template/empty residual in the last column': [
    { f0: -474, f1: 'has:colon19' },
    { f0: '+9s', f1: 'has:colon9' },
  ],
  'template/prefix consumes an entire value': [
    { a: 'prefix', b: 1 },
    { a: 'prefix2', b: 2 },
    { a: 'prefix34', b: 3 },
  ],
  'template/empty residual with a single column pair': rows(8, i => ({
    code: i === 0 ? 'ITEM' : `ITEM${i}`,
    n: i,
  })),

  // ── Shapes an independent fuzzer found that this corpus had missed ────
  // Bare top-level non-finite numbers. Nested ones always became null (as
  // JSON.stringify does); the standalone scalar path returned the string.
  'nonfinite/bare NaN': NaN,
  'nonfinite/bare Infinity': Infinity,
  'nonfinite/bare -Infinity': -Infinity,
  'nonfinite/nested': { a: [1, NaN], b: Infinity },

  // Rows sharing a key set but not a key order. They must not share a schema:
  // a schema carries one field order, so the second row was re-emitted in the
  // first row's order.
  'keyorder/rows with differing key order': [{ a: 1, b: 2 }, { b: 3, a: 4 }],
  'keyorder/three orders of the same keys': [
    { x: 1, y: 2, z: 3 },
    { z: 4, y: 5, x: 6 },
    { y: 7, x: 8, z: 9 },
  ],

  // A standalone object whose key set matches a nested object's. The outer
  // object matched the schema, and its array field was run through
  // String(value) — yielding the literal text "[object Object],false".
  'shapecollision/object key set matches its nested object': {
    foo: [{ foo: 1, bar: 2 }, false],
    bar: 9,
  },
  'shapecollision/array field beside a matching nested shape': {
    a: [{ a: 'x', b: 'y' }],
    b: [1, 2, 3],
  },

  // Control characters inside dictionary entries. The @D header is a single
  // comma-separated line, so a raw newline ended it early and destroyed the
  // rest of the document.
  'dictctl/repeated value with a trailing newline': {
    a: 'x'.repeat(11) + '\n',
    b: 'x'.repeat(11) + '\n',
  },
  'dictctl/repeated value with an embedded newline': rows(3, i => ({
    id: i + 1,
    desc: 'line one\nline two',
  })),
  'dictctl/repeated value with a tab': rows(3, i => ({ id: i + 1, d: 'aaaaaaaaaaa\tbbb' })),
  'dictctl/repeated value with a carriage return': rows(3, i => ({
    id: i + 1,
    d: 'aaaaaaaaaaa\r\nbbb',
  })),
  'dictctl/repeated value with surrounding spaces': rows(3, i => ({
    id: i + 1,
    d: '   padded value here   ',
  })),

  // ── Unbalanced brackets in string values ──────────────────────────────
  // splitRow/splitTopLevel treat ( [ { ) ] } as nesting depth. A lone closer
  // drove the depth negative and the splitter stopped seeing separators, so
  // the next field was swallowed into this value. Balanced runs are fine and
  // stay unquoted, so ordinary prose costs nothing.
  'brackets/lone closing square': { baz: 'p]', other: 1 },
  'brackets/lone closing brace': { baz: 'p}', other: 1 },
  'brackets/lone closing paren': { baz: 'p)', other: 1 },
  'brackets/lone opening paren': { baz: 'p(', other: 1 },
  'brackets/closers in schema rows': [{ a: 'x]y', b: 1 }, { a: 'z]w', b: 2 }],
  'brackets/balanced stays intact': [{ a: 'Hello (world)', b: 1 }, { a: 'Bye (now)', b: 2 }],
  'brackets/reversed order )( ': { a: ')(', b: 1 },
  'brackets/nested unbalanced': rows(20, i => ({ n: i, s: `a[b{c(${i}` })),

  // ── Date objects across levels ────────────────────────────────────────
  // Compaction is only reversible at Level 2+, and a bare top-level scalar is
  // never expanded at all, so those positions keep the ISO form.
  'date/object field': { x: new Date('2024-06-15T10:20:30.123Z') },
  'date/bare top level': new Date('2024-06-15T10:20:30.123Z'),
  'date/in array': [new Date('2024-06-15T10:20:30.123Z')],
  'date/in schema rows': rows(5, i => ({ n: i, d: new Date(Date.UTC(2024, 5, 15 + i)) })),

  // ── Schema display-name collisions ────────────────────────────────────
  // Level 1 writes fullName on the wire and the parser keys schemas by it, so
  // two shapes guessed into the same name silently overwrote one another.
  'schemaname/two shapes guessing the same name': [
    { p: 1, q: 2, extra: [[{ m: 1, n: 2 }, { m: 3, n: 4 }]] },
    { p: 3, q: 4, extra: [] },
    { p: 5, q: 6, extra: [] },
  ],

  // ── Values colliding with the encoder's own sigils and header syntax ──
  // Level 3 writes compacted UUIDs as ^<base62>, and the decoder treated any
  // unquoted leading '^' as one — so "^abc" became a UUID and "^!!!" threw.
  'sigil/caret prefix': { x: '^abc' },
  'sigil/caret with invalid base62': { x: '^!!!' },
  'sigil/caret in rows': rows(20, i => ({ n: i, s: `^tag${i % 4}` })),
  // A literal string shaped like the encoder's own compact-date output.
  'sigil/compact-date lookalike': { d: '20240615T102030Z' },
  'sigil/compact-date lookalike in rows': rows(20, i => ({ n: i, d: '20240615T102030Z' })),
  // Strings that are XRON header lines.
  'sigil/header-shaped strings': {
    a: '@v3', b: '@S A: x', c: '@N5 A', d: '@D:', e: '@X: 0', f: '@T 0: a{}', g: '@P: x',
  },
  'sigil/schema-reference lookalike': { a: 'A(1, 2)', b: '%0;' },

  // ── Field names the @S header could not carry ─────────────────────────
  'keyname/comma in key': [{ 'a,b': 1, c: 2 }, { 'a,b': 3, c: 4 }],
  'keyname/key ending in a type hint': [{ 'a?b': 1, c: 2 }, { 'a?b': 3, c: 4 }],
  'keyname/key with a space carrying a hint': [
    { 'my field': 5n, x: 1 },
    { 'my field': 6n, x: 2 },
  ],
  'keyname/quote in key': [{ 'a"b': 1, c: 2 }, { 'a"b': 3, c: 4 }],
  'keyname/key that looks like a header': [{ '@S x': 1, c: 2 }, { '@S x': 3, c: 4 }],

  // ── Year 0000 ────────────────────────────────────────────────────────
  'edge/year 0000': { d: '0000-01-01T00:00:00.000Z' },

  // ── Anonymous 2D arrays holding structures ───────────────────────────
  // encode2DArray writes object/array cells with encodeInlineValue, but the
  // anonymous-array decoder ran every cell through the scalar path, so they
  // came back as their own source text.
  'array2d/cells holding objects': [[{ a: 1 }, { b: 2 }], [{ a: 3 }, { b: 4 }]],
  'array2d/cells holding arrays': [[[1, 2], [3, 4]], [[5, 6], [7, 8]]],
  'array2d/mixed scalar and object cells': [[{ a: 1 }, 2], [{ a: 3 }, 4]],

  // ── UUIDs written with capital letters ────────────────────────────────
  // Base62 packs the 128-bit number only, so the case of the hex digits is lost.
  'uuidcase/bare upper case': '550E8400-E29B-41D4-A716-446655440000',
  'uuidcase/one object': {
    upper: '550E8400-E29B-41D4-A716-446655440000',
    mixed: '550e8400-E29B-41d4-a716-446655440000',
  },
  'uuidcase/120 unique rows': rows(120, i => {
    const tail = i.toString(16).padStart(12, '0')
    return {
      upper: `550E8400-E29B-41D4-A716-${tail.toUpperCase()}`,
      mixed: `6ba7b810-9DAD-11d1-80B4-${tail}`,
    }
  }),

  // ── U+2028 and U+2029, which `.` does not match ───────────────────────
  'linesep/repeated value beside another': rows(40, i => ({
    n: i + 1,
    a: i % 2 === 0 ? 'first line\u2028second line' : 'first para\u2029second para',
    b: `another_repeated_value_${i % 3}`,
  })),
  'linesep/in a column name': rows(40, i => ({ 'a\u2028b': i, 'c\u2029d': `repeated_value_${i % 3}` })),
  'linesep/in a nested object in a table': rows(40, i => ({
    n: i,
    o: { a: 'x\u2028y', b: 'p\u2029q', c: i },
  })),
  'linesep/in a standalone nested object': { o: { a: 'x\u2028y', b: 1 }, p: { a: 'p\u2029q', b: 2 } },

  // ── Line breaks and tabs in a name ────────────────────────────────────
  'keyname/newline in column name': rows(3, i => ({ 'a\nb': i, c: i + 1 })),
  'keyname/carriage return in column name': rows(3, i => ({ 'a\rb': i, c: i + 1 })),
  'keyname/tab in column name': rows(3, i => ({ 'a\tb': i, c: i + 1 })),
  'keyname/newline, return and tab in object keys': { 'a\nb': 1, 'c\rd': 2, 'e\tf': 3 },
  'keyname/line break in a nested object key': { o: { 'a\nb': 1, c: 2 }, p: 3 },

  // ── Text shaped like a date that names no real date ───────────────────
  'baddate/31 February in a date column': rows(41, i => ({
    n: i + 1,
    ts: i === 40 ? '2026-02-31' : new Date(Date.UTC(2026, 0, 1) + i * 86400000).toISOString().slice(0, 10),
  })),
  'baddate/24:00:00 in a timestamp column': rows(41, i => ({
    n: i + 1,
    ts: i === 40
      ? '2026-01-01T24:00:00Z'
      : new Date(Date.UTC(2026, 0, 1) + i * 3600000).toISOString().replace('.000Z', 'Z'),
  })),
  ...Object.fromEntries(
    ['2026-13-01', '2026-00-01', '2026-01-00', '2026-01-32'].flatMap(day => [
      [`baddate/${day} as one datetime`, { ts: `${day}T10:00:00Z` }],
      [`baddate/${day} datetimes in a table`, rows(40, i => ({ n: i + 1, ts: `${day}T10:00:00Z` }))],
    ]),
  ),

  // ── Schema names guessed from a key the decoder does not accept ───────
  'schemaname/underscore in a nested object key': rows(5, i => ({ id: i, user_info: { a: i, b: i + 1 } })),
  'schemaname/leading digit in a nested object key': rows(5, i => ({ id: i, '1st': { a: i, b: i + 1 } })),
  'schemaname/underscore in an array key': {
    user_infos: [{ id: 1, o: { p: 1, q: 2 } }, { id: 2, o: { p: 3, q: 4 } }],
  },

  // ── A first-column template that leaves a row starting with "@" ───────
  'template/first column residual starts with @': rows(40, i => ({
    email: `user${i || ''}@${'abc'[i % 3]}.com`,
    n: i,
  })),

  // ── BigInt inside a nested object in a table ──────────────────────────
  'numeric/bigint in a nested object': rows(5, i => ({ id: i, o: { b: 5n + BigInt(i), n: i } })),
  'numeric/negative bigint in a nested object': rows(5, i => ({ id: i, o: { b: -5n - BigInt(i), n: i } })),

  // ── Column templates that cut a value in an unsafe place ──────────────
  // A quote or bracket left open in the remainder swallows the next separator.
  'tmplsafe/nested quoted text in the first column': rows(40, i => ({
    user: { phone: `+6140000${1000 + i}`, n: i },
    city: 'Melbourne',
    id: i,
  })),
  'tmplsafe/nested quoted text in the second column': rows(40, i => ({
    id: i,
    user: { phone: `+6140000${1000 + i}`, n: i },
    city: 'Melbourne',
  })),
  'tmplsafe/nested name with a comma': rows(40, i => ({
    id: i,
    user: { name: `Smith, J${i}`, n: i },
    city: 'Melbourne',
  })),
  'tmplsafe/nested text with quotes': rows(40, i => ({
    id: i,
    to: { t: `say "hi" ${i}`, z: i },
    city: 'Melbourne',
  })),
  // A prefix ending in a backslash escapes the "{}" marker in the @T header.
  'tmplsafe/Windows folder': rows(40, i => ({ id: i, p: `C:\\data\\${GREEK[i % 5]}${i}.txt` })),
  'tmplsafe/Windows folder with a comma': rows(40, i => ({ id: i, p: `C:\\data\\${GREEK[i % 5]}${i}, x` })),
  'tmplsafe/line break then varied text': rows(40, i => ({
    id: i,
    p: `Main Street${'\n\r\t'[i % 3]}${GREEK[i % 5]}${i}`,
  })),
  'tmplsafe/text holding an escaped placeholder': rows(40, i => ({ id: i, p: `use \\{\\} here ${i}` })),
  // Prefix and suffix longer than the shortest value.
  'tmplsafe/overlapping prefix and suffix': rows(40, i => ({ id: i, p: 'a'.repeat(6 + (i % 9)), z: `q${i}` })),

  // ── A substring that takes a bracket out of quoted text ───────────────
  'substring/bracket inside quoted nested text': ['a,b41', 'x)', 'x)', 'x)'].map((name, i) => ({
    o: { name, n: i },
    z: i,
  })),

  // ── A substring that starts inside an escaped "%%" ────────────────────
  'substring/literal percent in nested text': [
    [20, 'user%1;'], [21, 'user%1;'], [27, 'user19%1;'],
  ].map(([i, name]) => ({ 'a?b': { name, n: i }, c2: 10n ** 18n + BigInt(i as number) })),
  'substring/literal percent repeated in a column': rows(40, i => ({ id: i, p: `${i} sold at 100% off today` })),

  // ── Deltas that do not add back to the value ──────────────────────────
  'numeric/small number beside a very large one': [9007199254740991, 1e-7, 1e300, 1e300, 1e300].map(
    (c1, i) => ({ c1, c2: `2026-06-0${i + 1}T09:30:00.000Z` }),
  ),
  'numeric/float column whose sum drifts': rows(40, i => ({ id: i, v: 1000 + i * 0.1 })),

  // ── Nested objects under one-letter keys ──────────────────────────────
  // Level 1 guesses the names "C" and "D", which are also short schema names.
  'nested/under one-letter keys': rows(40, i => ({ c: { x: i, y: 2 }, d: { p: 3, q: i } })),
  'nested/under keys that are each other\'s schema name': rows(3, i => ({
    b: { x: i, y: 2 },
    a: { p: 3, q: i },
  })),

  // ── Key sets that join to the same text ───────────────────────────────
  'keyname/two key sets that differ by where the comma is': [{ 'a,b': 1, c: 2 }, { a: 3, 'b,c': 4 }],
  'keyname/one key that looks like two': [{ 'a,b': 1 }, { a: 1, b: 2 }, { a: 3, b: 4 }],
  'keyname/nested key that looks like two': [{ o: { a: 1, b: 2 } }, { o: { a: 3, b: 4 } }, { o: { 'a,b': 5 } }],

  // ── "%" in text that starts like a reference ──────────────────────────
  // A column template can leave a remainder starting with "+" or "$".
  'substring/percent after a plus': ['+5%%', '0', '1'].map((v, i) => ({
    a: `Tax: ${v}`,
    b: `${i + 1} order shipped ${'xyz'[i]}`,
  })),
  'substring/percent after a dollar': ['$5%%', '0', '1'].map((v, i) => ({
    a: `Tax: ${v}`,
    b: `${i + 1} order shipped ${'xyz'[i]}`,
  })),

  // ── A column mixing BigInt and Number ─────────────────────────────────
  'numeric/bigint and number in one column': [{ v: 1n, w: 0 }, { v: 2, w: 0 }, { v: 3n, w: 0 }],
  'numeric/large bigint and number in one column': rows(40, i => ({
    v: i % 2 ? 9007199254740993n + BigInt(i) : i,
    w: 0,
  })),

  // Repeated text that goes into the substring dictionary, so U+2028 ends up
  // on the @P header line.
  'linesep/in a substring dictionary entry': rows(40, i => ({
    id: i,
    p: `${i} great offer\u2028ends soon ${i * 7}`,
  })),

  // ── Combined: dates and a large dictionary in one payload ─────────────
  'combined/dates plus 120-entry dictionary': (() => {
    const words = rows(120, i => `longtoken_${String(i).padStart(3, '0')}`)
    return rows(360, i => ({
      n: i + 1,
      tag: words[i % 120],
      ts: new Date(Date.UTC(2026, 5, 1) + i * 3600000).toISOString(),
      day: `2026-06-${dayOf(i)}`,
    }))
  })(),
}

describe('XRON round-trip identity property', () => {
  for (const [name, payload] of Object.entries(corpus)) {
    for (const level of LEVELS) {
      it(`${name} @ level ${level}`, () => {
        const encoded = XRON.stringify(payload, { level })
        const decoded = XRON.parse(encoded)
        expect(stable(decoded)).toBe(stable(payload))
      })
    }
  }
})

// A prefix or suffix that cuts an emoji in half leaves lone surrogates, which
// are destroyed when the document is written as UTF-8.
describe('XRON round trip through UTF-8 bytes', () => {
  const emojiCorpus: Record<string, unknown> = {
    'emoji with a shared first half': rows(40, i => ({
      id: i,
      p: `Big Sale ${['😀', '😁', '😂'][i % 3]} ${i}`,
    })),
    'emoji at the end with a shared first half': rows(40, i => ({
      id: i,
      p: `Big Sale ${i} now ${['😀', '😁'][i % 2]}`,
      z: `q${i}`,
    })),
    // U+1F600 and U+1FA00 share a second half, which a suffix must not start on
    'emoji at the start with a shared second half': ['😀', '🨀', '😀', '🨀'].map((e, i) => ({
      a: `${i + 1}${e} done today`,
      n: i,
    })),
  }
  for (const [name, payload] of Object.entries(emojiCorpus)) {
    for (const level of LEVELS) {
      it(`${name} @ level ${level}`, () => {
        const written = Buffer.from(XRON.stringify(payload, { level }), 'utf8').toString('utf8')
        expect(stable(XRON.parse(written))).toBe(stable(payload))
      })
    }
  }
})

describe('XRON round trip under the token cost model', () => {
  it('keeps a literal percent sign next to a substring reference', () => {
    const payload = corpus['substring/literal percent in nested text']
    const decoded = XRON.parse(XRON.stringify(payload, { level: 3, costModel: 'tokens' }))
    expect(stable(decoded)).toBe(stable(payload))
  })
})

describe('XRON anchored deltas', () => {
  it('keeps numbers whose deltas do not add back exactly', () => {
    const payload = corpus['numeric/small number beside a very large one']
    const decoded = XRON.parse(XRON.stringify(payload, { level: 3, deltaAnchorInterval: 2 }))
    expect(stable(decoded)).toBe(stable(payload))
  })
})

describe('XRON dictionary reference encoding', () => {
  // Guards the base-62 boundary at the unit level, so a regression names its
  // cause rather than surfacing as a mystery corruption three layers up.
  it('round-trips every dictionary index across the single/two-char boundary', () => {
    const words = rows(300, i => `dictionary_entry_${String(i).padStart(4, '0')}`)
    const payload = rows(900, i => ({ n: i + 1, tag: words[i % 300] }))
    const decoded = XRON.parse(XRON.stringify(payload, { level: 3 })) as typeof payload
    for (let i = 0; i < payload.length; i++) {
      expect(decoded[i].tag).toBe(payload[i].tag)
    }
  })
})

describe('XRON temporal decoding is total', () => {
  // A single unparseable column must degrade, never take the document down.
  it('does not throw on a temporal column whose anchor cannot be parsed', () => {
    const payload = rows(40, i => ({
      n: i + 1,
      ts: `2026-06-${dayOf(i)}`,
      a: `padding_alpha_${i % 12}`,
      b: `padding_beta_${i % 12}`,
      c: `padding_gamma_${i % 12}`,
    }))
    expect(() => XRON.parse(XRON.stringify(payload, { level: 3 }))).not.toThrow()
  })
})
