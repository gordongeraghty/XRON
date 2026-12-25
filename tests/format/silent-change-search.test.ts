/**
 * Search for silent changes: values that come back different from
 * parse(stringify(x)) without anyone asking for it.
 *
 * The corpus in lossless-property.test.ts holds the shapes we already know
 * about. This file generates new ones from awkward values, column names and
 * sequences, round-trips each under every option set, and shrinks any failure
 * to a small input. It is seeded, so a run in CI always tries the same cases.
 *
 * To search longer from a random seed (the seed is printed):
 *   XRON_SEARCH_SECONDS=60 npx vitest run tests/format/silent-change-search.test.ts
 * To repeat that run, also set XRON_SEARCH_SEED to the printed number.
 */

import { describe, it, expect, vi } from 'vitest'
import { XRON } from '../../src/index.js'
import type { XronOptions } from '../../src/types.js'

// Chosen from 1-80: between them they catch each silent change fixed so far
// when its fix is undone. Changing the generator changes what each seed finds.
const SEEDS = [4, 7, 12, 34, 38, 54]
const CASES_PER_SEED = 250
const MAX_ROWS = 70

const SEARCH_SECONDS = Number(process.env.XRON_SEARCH_SECONDS ?? 0)

const OPTION_SETS: XronOptions[] = [
  { level: 1 },
  { level: 2 },
  { level: 3 },
  { level: 'auto' },
  { level: 2, costModel: 'tokens' },
  { level: 3, costModel: 'tokens' },
  { level: 3, deltaAnchorInterval: 10 },
  { level: 3, deltaAnchorInterval: 10, deltaMonotonicIntegersOnly: true },
]

type Row = Record<string, unknown>

// ─── Random numbers ────────────────────────────────────────────────

/** mulberry32: small, seeded and repeatable. */
function createRandom(seed: number) {
  let state = Math.imul(seed, 2654435761) >>> 0
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const int = (n: number): number => Math.floor(next() * n)
  const pick = <T>(items: readonly T[]): T => items[int(items.length)]
  return { int, pick }
}

type Random = ReturnType<typeof createRandom>

// ─── Value kinds ───────────────────────────────────────────────────

/** One generator for each kind of value that has a way to be misread. */
function valueKinds({ int, pick }: Random): Record<string, () => unknown> {
  const pad2 = (n: number) => String(n).padStart(2, '0')

  const hex = (length: number, upper = false) => {
    const digits = upper ? '0123456789ABCDEF' : '0123456789abcdef'
    return Array.from({ length }, () => pick([...digits])).join('')
  }
  const uuid = (upper = false) => [8, 4, 4, 4, 12].map(n => hex(n, upper)).join('-')
  const anyCase = () => int(2) === 1

  const date = () => {
    const year = String(pick([2026, 1999, 1900, 2100, 1970, 9999, 1])).padStart(4, '0')
    return `${year}-${pad2(1 + int(12))}-${pad2(1 + int(28))}`
  }
  const time = () => `${pad2(int(24))}:${pad2(int(60))}:${pad2(int(60))}`

  return {
    // Identifiers
    uuidLower: () => uuid(),
    uuidUpper: () => uuid(true),
    uuidMixed: () => {
      const id = uuid()
      return id.slice(0, 9) + id.slice(9).toUpperCase()
    },
    uuidBraces: () => `{${uuid(anyCase())}}`,
    uuidNoDash: () => hex(32, anyCase()),
    uuidUrn: () => `urn:uuid:${uuid(anyCase())}`,
    caret: () => `^${hex(1 + int(22), anyCase())}`,

    // Dates, and text that nearly is one
    date,
    dateLowerT: () => `${date()}t${time()}z`,
    dateSpace: () => `${date()} ${time()}`,
    dateBad: () => `2026-${pad2(int(20))}-${pad2(int(40))}`,
    dateBadTime: () => `2026-${pad2(int(16))}-${pad2(int(34))}T${time()}Z`,
    dateOverflow: () => `${date()}T${pick(['24:00:00', '23:59:60', '25:10:00', '12:60:00'])}Z`,
    dateFraction: () =>
      `${date()}T${time()}.${'0'.repeat(int(3))}${int(1000)}${pick(['Z', '', '+00:00', '-00:00'])}`,
    dateOffset: () =>
      `${date()}T${time()}${pick(['+00:00', '-00:00', '+05:30', '-12:00', '+14:00', '+0530', '+99:99', '+05'])}`,
    dateNoSeconds: () => `${date()}T${time().slice(0, 5)}${pick(['Z', '', '+10:00'])}`,
    datePadded: () => pick([' ', '']) + date() + pick([' ', '\n']),
    dateLongYear: () => `${pick(['+002026', '-000001', '12026', '26'])}-01-02`,
    dateCompact: () => date().replaceAll('-', '') + pick(['', 'T120000Z', 'T120000']),

    // Numbers, booleans and text that looks like them
    numberText: () =>
      pick([
        '007', '1.0', '1.50', '+5', '-0', '1e5', '1E5', '0x1F', '.5', '5.', '1_000', '１２',
        'Infinity', '-Infinity', 'NaN', '9007199254740993', '1n', '-5n', '0b1', '1,000',
      ]),
    number: () =>
      pick([
        -0, 0, 1e21, 1e-7, 1.1, -1, 9007199254740991, 0.1 + 0.2, 1e300, 5e-324, 20260102,
        123456789012,
      ]),
    booleanText: () =>
      pick([
        'true', 'false', 'True', 'TRUE', 'null', 'NULL', 'undefined', '1', '0', 't', 'f', '-', '~', '',
      ]),
    booleanMix: () => pick([true, false, 1, 0, '1', '0', null]),
    bigint: () =>
      BigInt(pick(['1', '-1', '0', '9007199254740993', '-12345678901234567890'])) * BigInt(1 + int(9)),

    // Text that collides with the format's own syntax
    sigils: () => pick(['$', '%', '@', '&', '+', '#', '^']) + pick(['0', '1', '0;', 'S', 'X', 'N3', '1s', 'a']),
    spacing: () =>
      pick([
        ' a', 'a ', '\ta', 'a\t', 'a\r', '\u00a0a', 'a\u2028b', '\ufeffa', 'a\u0000b', '\u0085', '  ',
        '\\n', '\\', '"', "'", '""', 'a\\"b',
      ]),
    lineSeparators: () => `sale${pick(['\u2028', '\u2029', '\n', '\r'])}${int(3)}`,
    unicode: () =>
      pick(['é', 'e\u0301', 'ß', 'İ', 'ı', 'ﬁ', '\ud83d\ude00', '\ud83d', '\udc00x', 'ＡＢ']),
    brackets: () =>
      pick(['{}', '[]', '{', '}', 'a{}b', '{0}', '(x', 'x)', 'a: b', 'a:b', 'a,b']) + pick(['', int(50)]),
    schemaCall: () => pick(['User(a, b)', 'User_info(n, 1)', 'A(1)', 'f(x)']),

    // Text with shared beginnings and endings
    email: () => pick(['User', 'user', 'USER']) + int(200) + pick(['@Example.com', '@example.com']),
    handle: () => `user${pick(['', int(40)])}${pick(['@a.com', '@b.org', '@c.net', '$x', '~x', '%1;', ' (x)'])}`,
    url: () => `${pick(['HTTP', 'http'])}://X.com/${hex(4, anyCase())}`,
    colour: () => (int(2) ? '0x' : '#') + hex(6, anyCase()),

    // BigInt and Number in one column
    bigintOrNumber: () => (int(2) ? BigInt(int(100)) : int(100)),

    // "%" in text that starts like a reference or a delta
    signPercent: () => pick(['+', '$', 'Tax: +', 'Tax: $']) + pick(['5%%', '%%20', '%0;', '%', '5%', '0', '1']),
  }
}

/** Columns whose values follow from the row number, for delta and templates. */
const SEQUENCES: Record<string, (i: number) => unknown> = {
  intSequence: i => 100 + i,
  dateSequence: i => new Date(864e5 * (20000 + i)).toISOString().slice(0, 10),
  textSequence: i => String(1000 + i),
  paddedSequence: i => String(i).padStart(5, '0'),
  millisSequence: i => 1.76e12 + i * 1000,
  timestampSequence: i => new Date(1.76e12 + i * 6e4).toISOString(),
  floatSequence: i => i * 0.1,
  bigintSequence: i => 10n ** 18n + BigInt(i),
}

const COLUMN_NAMES = [
  'c0', 'user_info', '1st', 'a\nb', 'a\u2028b', 'a,b', 'a?b', 'Total Cost', 'x\ty', 'q"q', 'back\\n',
]

/** Keys for rows that do not all have the same fields. Some join to the same text. */
const KEY_SETS = [['a,b'], ['a', 'b'], ['a,b', 'c'], ['a', 'b,c'], ['c', 'a'], ['b']]

/** Keys whose guessed schema names are also the short names of other schemas. */
const ONE_LETTER_KEYS = [['c', 'd'], ['a', 'b'], ['b', 'a'], ['c', 'a', 'b']]

// ─── Cases ─────────────────────────────────────────────────────────

/** Table shapes that plain columns of values do not reach. */
function createSpecialTable(random: Random, kind: () => string, rowCount: number): Row[] {
  const { int, pick } = random
  const kinds = valueKinds(random)
  const rows = (make: (i: number) => Row) => Array.from({ length: rowCount }, (_, i) => make(i))

  return pick([
    // Nested objects under one-letter keys
    () => {
      const keys = pick(ONE_LETTER_KEYS)
      const inner = keys.map(() => kind())
      return rows(i => Object.fromEntries(keys.map((key, k) => [key, { [`x${k}`]: kinds[inner[k]](), n: i }])))
    },
    // Rows with different key sets
    () => {
      const value = kind()
      return rows(() => Object.fromEntries(pick(KEY_SETS).map(key => [key, kinds[value]()])))
    },
    // Lists inside a table
    () => {
      const item = kind()
      return rows(i => ({ id: i, list: Array.from({ length: int(4) }, () => kinds[item]()) }))
    },
    // Missing fields
    () => {
      const [first, second] = [kind(), kind()]
      return rows(i => ({
        id: i,
        ...(int(4) ? { p: kinds[first]() } : {}),
        ...(int(4) ? { q: kinds[second]() } : {}),
      }))
    },
    // A shared start before "%" text, beside text that repeats
    () => rows(i => ({
      a: `Tax: ${pick(['+5%%', '$5%%', '+%%20', '0', '1'])}`,
      b: `${i + 1} order shipped ${pick(['today', 'late', '100%'])}`,
    })),
    // Numbers of very different sizes, whose differences do not add back
    () => rows(i => ({
      n: pick([9007199254740991, 1e300, 1e300, 1e300, 1e-7, 0.1]),
      at: SEQUENCES.timestampSequence(i),
    })),
  ])()
}

/** A table, a bare value, a small object or a list of values. */
function createCase(random: Random): unknown {
  const { int, pick } = random
  const kinds = valueKinds(random)
  const names = Object.keys(kinds)

  const rowCount = pick([1, 2, 3, 12, 35, MAX_ROWS])
  const columnKinds = [
    pick(names),
    pick([...names, ...Object.keys(SEQUENCES)]),
    pick(Object.keys(SEQUENCES)),
  ]
  const value = (kind: string, row: number) => (SEQUENCES[kind] ? SEQUENCES[kind](row) : kinds[kind]())

  if (int(3) === 0) {
    const [first, second] = columnKinds
    return pick([
      () => kinds[first](),
      () => ({ v: kinds[first](), w: { z: kinds[second]?.() ?? 1 } }),
      () => Array.from({ length: rowCount }, () => kinds[first]()),
    ])()
  }

  if (int(4) === 0) return createSpecialTable(random, () => pick(names), rowCount)

  // Some tables have holes: a null in about one cell of six
  const holes = int(5) === 0
  const table: Row[] = Array.from({ length: rowCount }, (_, i) =>
    Object.fromEntries(
      columnKinds.map((kind, c) => [`c${c}`, holes && int(6) === 0 ? null : value(kind, i)]),
    ),
  )

  // A third of the tables give the first column an awkward name, and half of
  // those put a nested object in it
  if (int(3) !== 0) return table
  const name = pick(COLUMN_NAMES)
  const nest = int(2) === 1
  return table.map((row, i) => ({
    [name]: nest ? { name: kinds[columnKinds[0]](), n: i } : row.c0,
    c1: row.c1,
    c2: row.c2,
  }))
}

// ─── Checking and shrinking ────────────────────────────────────────

const stable = (value: unknown): string | undefined =>
  JSON.stringify(value, (_key, v) => (typeof v === 'bigint' ? `BIG${v}` : v))

/** UTF-8 cannot carry half of a surrogate pair, so such input is not re-encoded. */
function holdsLoneSurrogate(value: unknown): boolean {
  if (typeof value === 'string') return /\p{Surrogate}/u.test(value)
  if (value === null || typeof value !== 'object') return false
  return Object.entries(value).some(([k, v]) => holdsLoneSurrogate(k) || holdsLoneSurrogate(v))
}

/** What went wrong with this input, or null when it comes back unchanged. */
function failureOf(input: unknown, options: XronOptions): string | null {
  try {
    let text = XRON.stringify(input, options)
    if (!holdsLoneSurrogate(input)) text = Buffer.from(text, 'utf8').toString('utf8')
    const output = stable(XRON.parse(text, { strictValidation: true }))
    return output === stable(input) ? null : `came back as ${output?.slice(0, 300)}`
  } catch (error) {
    return `threw ${(error as Error).message}`
  }
}

/** Remove rows, then columns, for as long as the input still fails. */
function shrink(input: unknown, options: XronOptions): unknown {
  if (!Array.isArray(input)) return input
  const fails = (candidate: unknown[]) => candidate.length > 0 && failureOf(candidate, options) !== null

  let rows: unknown[] = input
  let removed = true
  while (removed) {
    removed = false
    for (let i = rows.length - 1; i >= 0; i--) {
      const fewer = rows.filter((_, j) => j !== i)
      if (fails(fewer)) {
        rows = fewer
        removed = true
      }
    }
  }

  if (!rows.every(row => row !== null && typeof row === 'object')) return rows
  for (const column of new Set((rows as Row[]).flatMap(row => Object.keys(row)))) {
    const narrower = (rows as Row[]).map(({ [column]: _dropped, ...rest }) => rest)
    if (fails(narrower)) rows = narrower
  }
  return rows
}

/** Round-trip one case under every option set, and report the first failure. */
function checkCase(input: unknown, seed: number): void {
  for (const options of OPTION_SETS) {
    const failure = failureOf(input, options)
    if (failure === null) continue
    const smallest = shrink(input, options)
    expect.fail(
      [
        `seed ${seed}, options ${JSON.stringify(options)}`,
        `smallest input (bigints shown as "BIG…"): ${stable(smallest)}`,
        failureOf(smallest, options) ?? failure,
      ].join('\n'),
    )
  }
}

// ─── Tests ─────────────────────────────────────────────────────────

function search(seed: number, shouldContinue: (done: number) => boolean): void {
  // The encoder warns about some of these inputs on purpose
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  try {
    const random = createRandom(seed)
    for (let done = 0; shouldContinue(done); done++) checkCase(createCase(random), seed)
  } finally {
    warn.mockRestore()
  }
}

describe('XRON silent-change search', () => {
  if (SEARCH_SECONDS > 0) {
    const seed = Number(process.env.XRON_SEARCH_SEED ?? Date.now() % 1_000_000_000)
    it(
      `finds no change in ${SEARCH_SECONDS}s from seed ${seed}`,
      () => {
        process.stdout.write(`XRON silent-change search: seed ${seed}\n`)
        const end = Date.now() + SEARCH_SECONDS * 1000
        search(seed, () => Date.now() < end)
      },
      (SEARCH_SECONDS + 60) * 1000,
    )
  } else {
    it.each(SEEDS)(
      'finds no change with seed %i',
      seed => search(seed, done => done < CASES_PER_SEED),
      60_000,
    )
  }
})
