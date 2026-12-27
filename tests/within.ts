/** Timed checks for CI machines of very different speeds. */
import { expect } from 'vitest';

/** Milliseconds that a fixed piece of string and map work takes here. */
function reference(): number {
  const start = performance.now();
  const seen = new Map<string, number>();
  for (let i = 0; i < 100_000; i++) seen.set(`key ${i % 50_000}`, i);
  let text = '';
  for (const [key, n] of seen) text += key.slice(1, 4) + n;
  if (text.length === 0) throw new Error('unreachable');
  return performance.now() - start;
}

/** What the reference takes on the computer that the limits were chosen on. */
const USUAL = 25;

/** Run it, and fail if it takes longer than `ms`, or longer in proportion on a slower machine. */
export function within<T>(ms: number, run: () => T): T {
  const before = reference();
  const start = performance.now();
  const result = run();
  const took = performance.now() - start;
  const slower = Math.max(1, before / USUAL, reference() / USUAL);
  expect(took).toBeLessThan(ms * slower);
  return result;
}
