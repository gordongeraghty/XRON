import { describe, it, expect } from 'vitest';
import { XRON } from '../../src/index.js';
import {
  estimateBpeStringTokens,
  estimateBpeNumberTokens,
} from '../../src/utils/token-counter.js';

describe('v0.5.0 Regressions & BPE Token-Aware Cost Model', () => {
  it('honours minCompressSize in level: auto when payload has no BigInt', () => {
    const small = [
      { id: 1, dept: 'Sales', active: true },
      { id: 2, dept: 'Sales', active: true },
    ];
    const json = JSON.stringify(small);
    const out = XRON.stringify(small, { level: 'auto', minCompressSize: 5000 });
    expect(out).toBe(json);
    expect(JSON.parse(out)).toEqual(small);
  });

  it('still compresses BigInt payloads below minCompressSize to stay lossless', () => {
    const smallBig = { id: 42n };
    const out = XRON.stringify(smallBig, { level: 'auto', minCompressSize: 5000 });
    expect(XRON.parse(out)).toEqual(smallBig);
  });

  it('counts quoted commas in @D: and @X: delta columns accurately in XRON.analyze()', async () => {
    const data = [
      { id: 100001, city: 'New York, NY', score: 10 },
      { id: 100002, city: 'Boston, MA', score: 20 },
      { id: 100003, city: 'New York, NY', score: 30 },
      { id: 100004, city: 'Boston, MA', score: 40 },
    ];
    const stats = await XRON.analyze(data);
    expect(stats.dictEntries).toBe(2);
    expect(stats.deltaColumns).toBe(2);
    expect(stats.tokenMode === 'exact' || stats.tokenMode === 'estimated').toBe(true);
  });

  it('predicts 1 BPE token for short words and distinguishes unsigned vs signed ints', () => {
    expect(estimateBpeStringTokens('Sales')).toBe(1);
    expect(estimateBpeStringTokens('Engineering')).toBe(1);
    expect(estimateBpeNumberTokens(245)).toBe(1);
    expect(estimateBpeNumberTokens('+1')).toBe(2);
    expect(estimateBpeNumberTokens(51000)).toBe(2);
    expect(estimateBpeNumberTokens('+1000')).toBe(3);
  });

  it('skips net-negative @D and @X substitutions under costModel: tokens while preserving lossless round-trip', () => {
    const employees = Array.from({ length: 50 }, (_, i) => ({
      id: i + 1,
      name: `User ${i + 1}`,
      dept: i % 2 === 0 ? 'Sales' : 'Engineering',
      salary: 50000 + i * 1000,
    }));

    const out = XRON.stringify(employees, { level: 'auto', costModel: 'tokens' });
    expect(XRON.parse(out, { strictValidation: true })).toEqual(employees);
    // "Sales" and "Engineering" are 1 BPE token each, so @D should not replace them with 2-token $0/$1
    expect(out).not.toContain('$0');
  });
});
