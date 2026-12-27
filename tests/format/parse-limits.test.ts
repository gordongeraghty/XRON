import { describe, it, expect, vi, afterEach } from 'vitest';
import { XRON } from '../../src/index.js';
import { parse, parseWithLimit } from '../../src/parse.js';

const TOO_DEEP = 'Maximum parsing depth exceeded';
const TOO_LONG = 'Maximum decoded length exceeded';

/** `levels` containers, the innermost holding `leaf` ('' makes it empty). */
function nest(levels: number, open: string, close: string, leaf: string): string {
  return open.repeat(levels) + leaf + close.repeat(levels);
}
const inlineArray = (n: number, leaf: string) => nest(n, '[', ']', leaf);
const inlineObject = (n: number, leaf: string) =>
  leaf === '' ? '{a: '.repeat(n - 1) + '{}' + '}'.repeat(n - 1) : nest(n, '{a: ', '}', leaf);
const jsonObject = (n: number, leaf: string) =>
  leaf === '' ? '{"a":'.repeat(n - 1) + '{}' + '}'.repeat(n - 1) : nest(n, '{"a":', '}', leaf);

/** `levels` objects written as indented key/value text. */
function indented(levels: number, leaf: string): string {
  const lines: string[] = [];
  const keyed = leaf === '' ? levels - 1 : levels;
  for (let i = 0; i < keyed - 1; i++) lines.push(`${' '.repeat(i)}a:`);
  lines.push(`${' '.repeat(keyed - 1)}a: ${leaf === '' ? '[]' : leaf}`);
  return lines.join('\n');
}

const shapes: Array<[string, (levels: number, leaf: string) => string]> = [
  ['inline array', (n, l) => `@v2\n${inlineArray(n, l)}`],
  ['inline object', (n, l) => `@v2\n${inlineObject(n, l)}`],
  ['@N cell array', (n, l) => `@v2\n@S A: c\n@N1 A\n${inlineArray(n, l)}`],
  ['@N cell object', (n, l) => `@v2\n@S A: c\n@N1 A\n${inlineObject(n, l)}`],
  ['@A cell array', (n, l) => `@v2\n@A 1 1\n${inlineArray(n, l)}`],
  ['@A cell object', (n, l) => `@v2\n@A 1 1\n${inlineObject(n, l)}`],
  ['indented text', indented],
  ['raw JSON array', inlineArray],
  ['raw JSON object', jsonObject],
];

describe('parser depth limit', () => {
  it.each(shapes)('%s: 64 levels pass, 65 non-empty levels throw', (_, build) => {
    expect(() => parse(build(64, '1'))).not.toThrow();
    expect(() => parse(build(64, ''))).not.toThrow();
    expect(() => parse(build(65, '1'))).toThrow(new TypeError(TOO_DEEP));
  });

  // The encoder's rule: an empty container never throws.
  it.each(shapes)('%s: an empty 65th level is accepted', (_, build) => {
    expect(() => parse(build(65, ''))).not.toThrow();
  });

  it('counts an inline array in a key/value block', () => {
    expect(() => parse(`@v2\n${indented(63, '[1]')}`)).not.toThrow();
    expect(() => parse(`@v2\n${indented(64, '[]')}`)).not.toThrow();
    expect(() => parse(`@v2\n${indented(64, '[1]')}`)).toThrow(TOO_DEEP);
  });

  it('counts an array written over several lines', () => {
    const doc = (keys: number) => {
      const lines = Array.from({ length: keys }, (_, i) => `${' '.repeat(i)}a:`);
      const pad = ' '.repeat(keys);
      return `@v2\n${lines.join('\n')}\n${pad}[\n${pad}1\n${pad}]`;
    };
    expect(() => parse(doc(63))).not.toThrow();
    expect(() => parse(doc(64))).toThrow(TOO_DEEP);
  });

  it('counts schema instances in an array written over several lines', () => {
    const doc = (n: number) => `@v2\n@S A: x\n[\n${nest(n, 'A(', ')', '1')}\n]`;
    expect(() => parse(doc(63))).not.toThrow();
    expect(() => parse(doc(64))).toThrow(TOO_DEEP);
  });

  it('counts schema instances', () => {
    const doc = (n: number) => `@v2\n@S A: x\n${nest(n, 'A(', ')', '1')}`;
    expect(() => parse(doc(64))).not.toThrow();
    expect(() => parse(doc(65))).toThrow(TOO_DEEP);
  });

  it('parses back everything stringify accepts at maxDepth 64', () => {
    const wrap = (n: number, leaf: unknown, f: (v: unknown) => unknown) => {
      let v = leaf;
      for (let i = 0; i < n; i++) v = f(v);
      return v;
    };
    const values: unknown[] = [];
    for (const n of [61, 62, 63, 64, 65]) {
      for (const leaf of [1, [], {}]) {
        const arr = wrap(n, leaf, v => [v]);
        const obj = wrap(n, leaf, v => ({ a: v }));
        values.push(arr, obj, [arr, arr], [[arr, 1], [arr, 2]], [{ id: 1, v: obj }, { id: 2, v: obj }], { p: obj, q: 1 });
      }
    }
    let accepted = 0;
    for (const value of values) {
      for (const level of [1, 2, 3, 'auto'] as const) {
        let text: string;
        try {
          text = XRON.stringify(value, { level, maxDepth: 64 });
        } catch {
          continue;
        }
        accepted++;
        expect(parse(text, { strictValidation: true })).toEqual(value);
      }
    }
    expect(accepted).toBeGreaterThan(100);
  });

  const valid: Array<[string, unknown]> = [
    ['70 comments holding ":("', Array.from({ length: 70 }, (_, i) => `comment ${i} :(`)],
    ['a string with 65 opening brackets', '['.repeat(65)],
    ['64 folders ending in a backslash', Array.from({ length: 64 }, (_, i) => `C:\\Data\\folder${i}\\`)],
    ['64 unclosed "(" in folders ending in a backslash', Array.from({ length: 70 }, (_, i) => `C:\\old(\\${i}\\`)],
  ];
  it.each(valid)('accepts %s', (_, value) => {
    for (const level of [1, 2, 3, 'auto'] as const) {
      expect(parse(XRON.stringify(value, { level }), { strictValidation: true })).toEqual(value);
    }
    expect(parse(JSON.stringify(value))).toEqual(value);
  });

  it('throws on nesting that appears only after @P expansion', () => {
    const doc = `@v3\n@S A: c\n@P: [[[[[[[[[[, ]]]]]]]]]]\n@N1 A\n${'%0;'.repeat(2000)}${'%1;'.repeat(2000)}`;
    const start = Date.now();
    expect(() => parse(doc)).toThrow(TOO_DEEP);
    expect(Date.now() - start).toBeLessThan(2000);
  });

  it('throws on nesting that appears only after @T expansion', () => {
    // The header only holds text; the nesting exists once it is put around the cell.
    const doc = `@v2\n@S A: c\n@T 0: ${'['.repeat(2000)}{}${']'.repeat(2000)}\n@N1 A\n1`;
    const start = Date.now();
    expect(() => parse(doc)).toThrow(TOO_DEEP);
    expect(Date.now() - start).toBeLessThan(2000);
  });
});

describe('parser decoded-length limit', () => {
  const long = 'x'.repeat(100);
  // Each document is small except for the one thing it multiplies.
  const cases: Array<[string, string, number]> = [
    ['@D references', `@v2\n@D: ${long}\n@A 1 3\n$0, $0, $0`, 200],
    ['@P references', `@v3\n@S A: c\n@P: ${long}\n@N1 A\n%0;%0;%0;`, 200],
    ['@T prefix and suffix', `@v2\n@S A: c\n@T 0: ${long}{}${long}\n@N2 A\n1\n2`, 200],
    ['empty @T applications', `@v2\n@S A: c\n${'@T 0: {}\n'.repeat(50)}@N2 A\n1\n2`, 119],
    ['~ copies in an @N table', `@v3\n@S A: c\n@X:\n@N4 A\n${long}\n~\n~\n~`, 300],
    ['~ copies in an @A table', `@v3\n@A 4 1\n${long}\n~\n~\n~`, 300],
    ['numeric delta cells', `@v3\n@S A: c\n@X: 0\n@N4 A\n${'1'.repeat(15)}\n+1\n+1\n+1`, 250],
    ['temporal delta cells', '@v3\n@S A: c\n@X: 0\n@N3 A\n20260101T000000Z\n+1s\n+1s', 190],
    ['bigint delta cells', `@v3\n@S A: c?i\n@X: 0\n@N4 A\n${'9'.repeat(100)}n\n+1\n+1\n+1`, 300],
    ['field names in a table', `@v2\n@S A: ${long}\n@N3 A\n1\n2\n3`, 200],
    ['field names in schema instances', `@v2\n@S A: ${long}\n[\nA(1)\nA(2)\nA(3)\n]`, 200],
  ];

  it.each(cases)('charges %s', (_, doc, limit) => {
    expect(() => parseWithLimit(doc, undefined, 100_000)).not.toThrow();
    expect(() => parseWithLimit(doc, undefined, limit)).toThrow(new RangeError(TOO_LONG));
  });

  // In JSON each field costs its name, two quotes, a colon, a comma and a value.
  // Each row costs 50 more.
  it('charges every field more than its name', () => {
    const doc = `@v2\n@S A: c\n@N100 A\n${'1\n'.repeat(100)}`;
    expect(() => parseWithLimit(doc, undefined, 5900)).not.toThrow();
    expect(() => parseWithLimit(doc, undefined, 5899)).toThrow(TOO_LONG);
  });

  it.each([
    ['a schema table', `@v2\n@S A: c\n@N100 A\n${'1\n'.repeat(100)}`],
    ['an @A table', `@v2\n@A 100 1\n${'1\n'.repeat(100)}`],
  ])('charges 50 for every row of %s', (_, doc) => {
    expect(() => parseWithLimit(doc, undefined, 4999)).toThrow(TOO_LONG);
    expect(() => parseWithLimit(doc, undefined, 5900)).not.toThrow();
  });

  it('is unlimited in the library', () => {
    expect(() => parse(cases[0][1])).not.toThrow();
  });
});

describe('parser header validation', () => {
  afterEach(() => vi.restoreAllMocks());

  it.each([
    ['@T', '@v3\n@S A: c, d\n@X:\n@T 5000000: {}\n@N2 A\n1, 2\n3, 4'],
    ['@X', '@v3\n@S A: c, d\n@X: 5000000\n@N2 A\n1, 2\n3, 4'],
  ])('reports a %s column index beyond the columns and skips it', (_, doc) => {
    expect(() => parse(doc, { strictValidation: true })).toThrow(/column 5000000/);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(parse(doc)).toEqual([{ c: 1, d: 2 }, { c: 3, d: 4 }]);
    expect(warn).toHaveBeenCalled();
  });

  it('reports a malformed @C line', () => {
    const doc = '@v1\n@C zzz\n@A 1 1\n1';
    expect(() => parse(doc, { strictValidation: true })).toThrow(/Malformed checksum/);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(parse(doc)).toEqual([[1]]);
    expect(warn).toHaveBeenCalled();
  });

  it('reports a second @C line and does not check it', () => {
    const doc = '@v1\n@C zzz\n@C 00000000\n@C 00000000\n@A 1 1\n1';
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(parse(doc)).toEqual([[1]]);
    expect(warn.mock.calls.map(c => c[0])).toEqual([
      'XRON: Malformed checksum line',
      'XRON: More than one @C line',
    ]);
  });

  it('keeps the first @T of a column and reports a second', () => {
    const doc = '@v2\n@S A: c, d\n@T 0: x{}\n@T 0: y{}\n@N1 A\n1, 2';
    expect(() => parse(doc, { strictValidation: true })).toThrow(/second @T for column 0/);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(parse(doc)).toEqual([{ c: 'x1', d: 2 }]);
  });

  it('accepts a base62 UUID of 22 characters', () => {
    expect(() => parse(`@v3\n[^${'1'.repeat(22)}]`)).not.toThrow();
    expect(() => parse(`@v3\n[^${'1'.repeat(23)}]`)).toThrow(/base62/);
  });

  it('keeps a key whose nested block is only blank lines', () => {
    expect(parse('@v2\na:\n\nb: 1')).toEqual({ a: {}, b: 1 });
  });

  it('keeps the text "\\x00PCNT\\x00" (it once decoded to "%")', () => {
    const value = Array.from({ length: 8 }, (_, id) => ({ id, note: `${id} shared phrase here 100% \x00PCNT\x00 %% ${id}` }));
    const out = XRON.stringify(value, { level: 3 });
    expect(out).toContain('@P:');
    expect(parse(out, { strictValidation: true })).toEqual(value);
  });

  it('still accepts a missing @C in strict mode', () => {
    expect(parse('@v1\n@A 1 1\n1', { strictValidation: true })).toEqual([[1]]);
  });
});
