/** Work must grow with the size of the input, not with its square. */
import { describe, it, expect, vi } from 'vitest';
import { parse } from '../../src/parse.js';
import { decodeRepeatRows } from '../../src/pipeline/delta.js';

// Slow CI machines need more than the usual 5 seconds.
vi.setConfig({ testTimeout: 120_000 });

const N = 50_000;
/** A first row of N cells, then N - 1 rows of one cell. */
const ragged = (rest: string): string[][] => [
  new Array(N).fill('a'),
  ...Array.from({ length: N - 1 }, () => [rest]),
];

describe('rows shorter than the first', () => {
  it('copies repeat markers in time linear in the cells', () => {
    const rows = ragged('~');
    const start = Date.now();
    const out = decodeRepeatRows(rows);
    expect(Date.now() - start).toBeLessThan(2000);
    expect(out[N - 1]).toEqual(['a']);
  });

  it('keeps repeat results for uneven rows', () => {
    expect(decodeRepeatRows([['a', 'b'], ['~'], ['~', '~', '~']])).toEqual([
      ['a', 'b'],
      ['a'],
      ['a', undefined, '~'],
    ]);
  });

  it('infers delta columns (no @X header) from uneven rows', () => {
    expect(parse('@v3\n@S A: c, d\n@N3 A\n10, x\n+1\n+1')).toEqual([
      { c: 10, d: 'x' },
      { c: 11, d: '' },
      { c: 12, d: '' },
    ]);
  });

  it('infers delta columns in time linear in the cells', () => {
    const rows = ragged('b').map(row => row.join(','));
    const doc = `@v3\n@S A: c\n@N${N} A\n${rows.join('\n')}`;
    const start = Date.now();
    expect(parse(doc)).toHaveLength(N);
    expect(Date.now() - start).toBeLessThan(2000);
  });
});
