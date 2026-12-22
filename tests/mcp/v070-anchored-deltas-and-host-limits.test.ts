import { describe, expect, it } from 'vitest';
import { XRON } from '../../src/index.js';
import { HOST_LIMITS } from '../../src/mcp/tools.js';

function makeGa4Rows(count: number) {
  return Array.from({ length: count }, (_, i) => ({
    row_id: 100000 + i,
    event_ts_ms: 1766000000 + i * 60,
    date: '2026-12-21',
    channel: i % 3 === 0 ? 'organic_search' : i % 3 === 1 ? 'paid_social' : 'direct',
    country: i % 2 === 0 ? 'AU' : 'US',
    device: i % 4 === 0 ? 'mobile' : 'desktop',
    sessions: 120 + (i % 17),
    conversions: i % 5,
    revenue: Number((45.25 + (i % 7) * 12.5).toFixed(2)),
    bounce_rate: Number((0.31 + (i % 4) * 0.05).toFixed(2)),
  }));
}

function makeMetaRows(count: number) {
  return Array.from({ length: count }, (_, i) => ({
    row_id: 50000 + i,
    account_id: 123456789,
    campaign: i % 2 === 0 ? 'brand_search_au' : 'retargeting_q4',
    adset: i % 3 === 0 ? 'broad_25_54' : 'lookalike_1pct',
    placement: i % 2 === 0 ? 'instagram_reels' : 'facebook_feed',
    impressions: 1200 + (i % 11) * 50,
    clicks: 40 + (i % 9),
    spend: Number((18.4 + (i % 5) * 3.15).toFixed(2)),
    roas: Number((2.1 + (i % 6) * 0.25).toFixed(2)),
    ctr: Number((0.032 + (i % 3) * 0.004).toFixed(3)),
  }));
}

function maxRowsWithinBytes(build: (n: number) => string, limit: number): number {
  let lo = 1;
  let hi = 400;
  let best = 0;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (Buffer.byteLength(build(mid), 'utf8') <= limit) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best;
}

describe('XRON v0.7.0 @X-10m anchored monotonic-integer deltas & host byte limits', () => {
  it('emits literal anchors every 10 rows on monotonic ints while keeping floats literal and round-tripping losslessly', () => {
    const rows = makeGa4Rows(35);
    const encoded = XRON.stringify(rows, {
      level: 3,
      deltaAnchorInterval: 10,
      deltaMonotonicIntegersOnly: true,
    });
    expect(encoded.startsWith('@v3')).toBe(true);
    const parsed = XRON.parse(encoded, { strictValidation: true });
    expect(parsed).toEqual(rows);

    const dataStart = encoded.split('\n').findIndex((l) => l.startsWith('@N')) + 1;
    const dataLines = encoded.split('\n').slice(dataStart);
    expect(dataLines.length).toBe(35);
    // Row 0, 10, 20, 30 must carry literal row_id anchors (not +1)
    for (const anchorIdx of [0, 10, 20, 30]) {
      expect(dataLines[anchorIdx].startsWith(`${100000 + anchorIdx}`)).toBe(true);
    }
    // Non-anchor rows use +1 delta on monotonic row_id
    expect(dataLines[1].startsWith('+1')).toBe(true);
    expect(dataLines[11].startsWith('+1')).toBe(true);
    // Volatile revenue float column must NOT appear in @X header
    const xHeader = encoded.split('\n').find((l) => l.startsWith('@X:')) ?? '';
    expect(xHeader).toContain('0');
    expect(xHeader).toContain('1');
    expect(xHeader).not.toContain('8');
    expect(xHeader).not.toContain('9');
  });

  it('measures exact deterministic inline row counts at 7,800 B and 8,800 B', () => {
    const results = {
      ga4_json_7800: maxRowsWithinBytes((n) => JSON.stringify(makeGa4Rows(n)), HOST_LIMITS.vscode_copilot_bytes),
      ga4_s_7800: maxRowsWithinBytes((n) => XRON.stringify(makeGa4Rows(n), { level: 2 }), HOST_LIMITS.vscode_copilot_bytes),
      ga4_x10m_7800: maxRowsWithinBytes(
        (n) => XRON.stringify(makeGa4Rows(n), { level: 3, deltaAnchorInterval: 10, deltaMonotonicIntegersOnly: true }),
        HOST_LIMITS.vscode_copilot_bytes,
      ),
      ga4_s_8800: maxRowsWithinBytes((n) => XRON.stringify(makeGa4Rows(n), { level: 2 }), HOST_LIMITS.antigravity_and_codex_bytes),
      ga4_x10m_8800: maxRowsWithinBytes(
        (n) => XRON.stringify(makeGa4Rows(n), { level: 3, deltaAnchorInterval: 10, deltaMonotonicIntegersOnly: true }),
        HOST_LIMITS.antigravity_and_codex_bytes,
      ),
      meta_s_8800: maxRowsWithinBytes((n) => XRON.stringify(makeMetaRows(n), { level: 2 }), HOST_LIMITS.antigravity_and_codex_bytes),
      meta_x10m_8800: maxRowsWithinBytes(
        (n) => XRON.stringify(makeMetaRows(n), { level: 3, deltaAnchorInterval: 10, deltaMonotonicIntegersOnly: true }),
        HOST_LIMITS.antigravity_and_codex_bytes,
      ),
    };
    console.log('XRON_DETERMINISTIC_HOST_ROW_LIMITS=' + JSON.stringify(results));
    expect(results.ga4_s_7800).toBeGreaterThan(results.ga4_json_7800 * 3);
    expect(results.ga4_x10m_7800).toBeGreaterThan(results.ga4_s_7800);
    expect(results.ga4_x10m_8800).toBeGreaterThan(results.ga4_s_8800);
    expect(results.meta_s_8800).toBeGreaterThan(100);
    // Verify lossless round-trip at the exact 8,800 B boundary
    const boundaryRows = makeGa4Rows(results.ga4_x10m_8800);
    const enc = XRON.stringify(boundaryRows, { level: 3, deltaAnchorInterval: 10, deltaMonotonicIntegersOnly: true });
    expect(Buffer.byteLength(enc, 'utf8')).toBeLessThanOrEqual(HOST_LIMITS.antigravity_and_codex_bytes);
    expect(XRON.parse(enc, { strictValidation: true })).toEqual(boundaryRows);
  });
});
