/** Small inputs that once took many seconds, or failed, to encode. */
import { describe, it, expect } from 'vitest';
import { XRON } from '../../src/index.js';
import { detectColumnTemplates } from '../../src/pipeline/column-template.js';
import { extractSchemas } from '../../src/pipeline/schema.js';

function within<T>(ms: number, run: () => T): T {
  const start = performance.now();
  const result = run();
  expect(performance.now() - start).toBeLessThan(ms);
  return result;
}

describe('encoding time and size', () => {
  const n = 100_000;
  const a = 'a'.repeat(n);
  const rest = 'a'.repeat(n / 2) + 'b' + 'c'.repeat(n / 2);

  it('does not keep a long key once for each object shape', () => {
    const inner: unknown[] = [];
    for (let i = 0; i < 300; i++) inner.push({ [`a${i}`]: 0, b: 0 }, { [`a${i}`]: 1, b: 1 });
    const data = { ['k'.repeat(200_000)]: inner };
    const text = within(2000, () => XRON.stringify(data, { level: 1 }));
    expect(text.length).toBeLessThan(1_000_000);
    expect(XRON.parse(text, { strictValidation: true })).toEqual(data);
  });

  it('finds the schema of a nested object without a search', () => {
    const row = () => Object.fromEntries(Array.from({ length: 12_000 }, (_, i) => [`k${i}`, { [`a${i}`]: 1, b: 0 }]));
    const data = [row(), row()];
    const text = within(3000, () => XRON.stringify(data, { level: 2 }));
    expect(XRON.parse(text, { strictValidation: true })).toEqual(data);
  });

  it('finds a common prefix in linear time', () => {
    within(1000, () => detectColumnTemplates([[`${a}x`], [rest]]));
  });

  it('finds a common suffix in linear time', () => {
    within(1000, () => detectColumnTemplates([[`x${a}`], [a.slice(10) + 'b' + a.slice(0, 10)]]));
  });

  it('collects schema instances in one pass', () => {
    const data: unknown[] = [];
    for (let i = 0; i < 6000; i++) data.push({ [`a${i}`]: 0, b: 0 }, { [`a${i}`]: 1, b: 1 });
    const schemas = within(2000, () => extractSchemas(data));
    expect(schemas.size).toBe(6000);
  });

  it.each([1, 2] as const)('encodes 200,000 rows at level %i', level => {
    const rows = Array.from({ length: 200_000 }, (_, i) => ({ a: i % 7, b: i % 3 }));
    const out = XRON.stringify(rows, { level });
    expect((XRON.parse(out) as unknown[]).length).toBe(rows.length);
  });

  it('reads back every BigInt column it writes, however long the numbers', () => {
    const base = 10n ** 100_001n;
    const rows = [0n, 1n, 2n, 3n].map(i => ({ id: base + i, name: 'x' }));
    const text = XRON.stringify(rows, { level: 3 });
    expect(XRON.parse(text, { strictValidation: true })).toEqual(rows);
  });
});
