import { describe, it, expect, vi } from 'vitest';
import { XRON } from '../../../src/index.js';
import { buildSubstringDictionary } from '../../../src/pipeline/substring-dict.js';
import { referenceSubstringDictionary } from './substring-dict-reference.js';

// Slow CI machines need more than the usual 5 seconds.
vi.setConfig({ testTimeout: 120_000 });

/** A seeded generator, so a failure can be repeated. */
function random(seed: number) {
  const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const int = (n: number) => Math.floor(next() * n);
  const pick = <T>(a: readonly T[]) => a[int(a.length)];
  return { next, int, pick };
}
type Random = ReturnType<typeof random>;

const word = (r: Random, alphabet: readonly string[], length: number) =>
  Array.from({ length }, () => r.pick(alphabet)).join('');

const LETTERS = [...'abcdefghijklmnopqrstuvwxyz0123456789 '];
const PHRASES = ['campaign_name_', 'https://example.com/', 'Paid Search', 'user@example.com', ' AU ', 'status: '];

const kinds: Array<[string, (r: Random) => string]> = [
  ['repetitive text', r => word(r, PHRASES, 1 + r.int(3)) + r.int(100)],
  ['unique text', r => word(r, LETTERS, r.int(30))],
  ['4-letter-alphabet text', r => word(r, [...'acgt'], r.int(30))],
  ['emoji', r => word(r, ['🙂', '🚀', 'a', 'b', 'é', '漢'], r.int(20))],
  ['brackets and quotes', r => word(r, ['(x)', '[', ']', '{y}', '"', '\\', 'item', ' ', ','], r.int(10))],
  ['percent signs', r => word(r, ['100%', '%%', 'rate ', 'total'], r.int(8))],
  ['identical cells', () => 'the same cell every time'],
  ['cells over 50 characters', r => word(r, PHRASES, 1) + 'x'.repeat(50 + r.int(30)) + word(r, PHRASES, 1)],
  ['special cells', r => r.pick(['$1', '+12345678', '-12345678', '-', '~', '', 'short', 'long enough value'])],
];

describe('substring search matches the full search below its limits', () => {
  it('has something to compare', () => {
    const r = random(1);
    const cells = Array.from({ length: 25 }, () => [kinds[0][1](r)]);
    expect(referenceSubstringDictionary(cells).length).toBeGreaterThan(0);
  });

  it.each(kinds)('%s', (_, cell) => {
    for (let seed = 1; seed <= 6; seed++) {
      const r = random(seed);
      const cells = Array.from({ length: 1 + r.int(25) }, () => [cell(r), cell(r)]);
      for (const minLength of [4, 6, 8]) {
        for (const minFrequency of [2, 3, 5]) {
          for (const costModel of ['chars', 'tokens'] as const) {
            const expected = referenceSubstringDictionary(cells, minLength, minFrequency, 32, costModel);
            expect(
              buildSubstringDictionary(cells, minLength, minFrequency, 32, costModel),
              `seed ${seed}, ${minLength}/${minFrequency}/${costModel}`,
            ).toEqual(expected);
          }
        }
      }
    }
  });
});

describe('substring search limits', () => {
  const values = (cells: string[][]) => buildSubstringDictionary(cells).map(e => e.value);

  it('reads at most 1,000,000 characters of cells', () => {
    const filler = Array.from({ length: 1000 }, () => ['z'.repeat(1000)]);
    const late = [['late repeated value'], ['late repeated value'], ['late repeated value']];
    expect(values(late)).toContain('late repeated value');
    expect(values([...filler, ...late])).not.toContain('late repeated value');
  });

  it('skips a cell that does not fit and keeps reading', () => {
    const huge = ['z'.repeat(1_000_001)];
    const later = [['later repeated value'], ['later repeated value'], ['later repeated value']];
    expect(values([huge, ...later])).toContain('later repeated value');
  });

  // Each limit below is seen in whether a value that comes late is still found.
  const value = 'THIS VALUE COMES AFTER EVERYTHING ELSE';
  const late = [[value], [value], [value]];

  /** Cells of 100 characters in which no piece of 6 is ever frequent. */
  const unique = (count: number) => {
    const r = random(11);
    return Array.from({ length: count }, () => [word(r, LETTERS, 100)]);
  };

  // Without pruning, text like this would use up every step.
  it('spends no steps on rare pieces', () => {
    expect(values([...unique(9000), ...late])).toContain(value);
  });

  it('leaves out a cell past 1,000,000 characters, with steps to spare', () => {
    expect(values([...unique(10_000), ...late])).not.toContain(value);
  });

  it('stops after its step budget', () => {
    const same = Array.from({ length: 100 }, () => ['z'.repeat(1000)]);
    expect(values([...same, ...late])).not.toContain(value);
  });

  // About 1,400,000 different pieces, each frequent, in 1,400,000 steps
  it('stores at most 1,000,000 pieces', () => {
    const r = random(5);
    const cells = Array.from({ length: 450 }, () => [word(r, [...'acgt'], 100)]);
    expect(values([...cells.slice(0, 200), ...late])).toContain(value);
    expect(values([...cells, ...late])).not.toContain(value);
  });

  // Every short piece of a 4-letter alphabet is frequent, so nothing is pruned.
  it('stays bounded on a small alphabet, and stays lossless', () => {
    const r = random(7);
    const rows = Array.from({ length: 5000 }, (_, id) => ({ id, dna: word(r, [...'acgt'], 100) }));
    const cells = rows.map(row => [row.dna]);
    const start = Date.now();
    expect(() => buildSubstringDictionary(cells)).not.toThrow();
    expect(Date.now() - start).toBeLessThan(10_000);
    const out = XRON.stringify(rows, { level: 3 });
    expect(XRON.parse(out, { strictValidation: true })).toEqual(rows);
  }, 60_000);
});
