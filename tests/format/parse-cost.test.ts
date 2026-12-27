/**
 * Small documents that once took seconds, or all the memory, to decode. The
 * limits are several times what the current code takes.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { parse } from '../../src/parse.js';

afterEach(() => vi.restoreAllMocks());

function within(ms: number, run: () => void): void {
  const start = performance.now();
  run();
  expect(performance.now() - start).toBeLessThan(ms);
}

describe('decoding time', () => {
  it('hashes the document once, however many @C lines it has', () => {
    const doc = `@v3\n${'@C 00000000\n'.repeat(1000)}[${'x'.repeat(4_000_000)}]`;
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    within(2000, () => parse(doc));
  });

  it('does not copy blank lines at every level of a key/value block', () => {
    const keys = Array.from({ length: 63 }, (_, i) => `${' '.repeat(i)}a:`).join('\n');
    const doc = `@v2\n${keys}\n${'\n'.repeat(2_000_000)}${' '.repeat(63)}a: 1`;
    within(1500, () => parse(doc));
  });

  it('reads an @X line in linear time', () => {
    const doc = `@v3\n@X:${' '.repeat(150_000)}x\u2028y\n[1]`;
    within(1000, () => expect(parse(doc)).toEqual([1]));
  });

  it('keeps quoted text in one piece, not one for each character', () => {
    const doc = `@v3\n@S A: a\n@X:\n@P: ${'x'.repeat(1_000_000)}\n@N20 A\n${'"%0;"\n'.repeat(20)}`.trimEnd();
    const before = process.memoryUsage().heapUsed;
    const out = parse(doc) as { a: string }[];
    expect(process.memoryUsage().heapUsed - before).toBeLessThan(200_000_000);
    expect(out[19].a.length).toBe(1_000_000);
  });

  it('warns once, not once for each wrong column number', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    parse(`@v3\n@S A: a\n@X: ${'9,8,'.repeat(1000)}7\n${'@T 0: x{}\n'.repeat(1000)}@N1 A\n1`);
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it('refuses a base62 UUID over 22 characters at once', () => {
    const doc = `@v3\n[^${'z'.repeat(200_000)}]`;
    within(500, () => expect(() => parse(doc)).toThrow(/base62/));
  });

  it('refuses arithmetic on a BigInt delta column over 100,000 digits', () => {
    const doc = `@v3\n@S A: a?i\n@X: 0\n@N20 A\n${'9'.repeat(4_000_000)}n\n${'+1\n'.repeat(19)}`.trimEnd();
    within(2000, () => expect(() => parse(doc)).toThrow(RangeError));
  });

  it('splits a row without rebuilding it at every level', () => {
    let row = 'x'.repeat(6_000_000);
    for (let i = 0; i < 64; i++) row = `A(${row})`;
    within(8000, () => parse(`@v2\n@S A: a\n@N1 A\n${row}`));
  });
});
