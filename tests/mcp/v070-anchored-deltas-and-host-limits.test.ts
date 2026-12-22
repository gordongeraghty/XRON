import { describe, expect, it } from 'vitest';
import { XRON } from '../../src/index.js';
import {
  CLAUDE_MAX_RESULT_SIZE_CHARS,
  HOST_LIMITS,
  STANDALONE_TOOLS,
  hasLongLineOverLimit,
} from '../../src/mcp/tools.js';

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

describe('Q1 2027 MCP host limits, _meta and long-line guard', () => {
  it('keeps legacy thresholds and adds verified host-limit constants', () => {
    expect(HOST_LIMITS.vscode_copilot_bytes).toBe(7800);
    expect(HOST_LIMITS.antigravity_and_codex_bytes).toBe(8800);
    expect(HOST_LIMITS.bare_hosts_safe_bytes).toBe(9500);
    expect(HOST_LIMITS.context_mode_safe_bytes).toBe(4000);
    expect(HOST_LIMITS.vscode_copilot_v1146_bytes).toBe(20 * 1024);
    // context-mode REPLACE_TRIGGER_BYTES = 4096; Codex 10,000 B; Antigravity 10,240 B
    expect(HOST_LIMITS.context_mode_safe_bytes).toBeLessThan(4096);
    expect(HOST_LIMITS.bare_hosts_safe_bytes).toBeLessThan(10000);
  });

  it('advertises anthropic/maxResultSizeChars on xron_decompress only', () => {
    const tool = STANDALONE_TOOLS.find((t) => t.name === 'xron_decompress') as
      | (Record<string, unknown> & { _meta?: Record<string, unknown> })
      | undefined;
    expect(tool?._meta).toEqual({ 'anthropic/maxResultSizeChars': 200000 });
    expect(CLAUDE_MAX_RESULT_SIZE_CHARS).toBe(200000);
    for (const t of STANDALONE_TOOLS.filter((x) => x.name !== 'xron_decompress')) {
      expect((t as Record<string, unknown>)._meta).toBeUndefined();
    }
    // _meta must survive JSON-RPC tools/list serialization
    const wire = JSON.parse(JSON.stringify({ tools: STANDALONE_TOOLS }));
    expect(wire.tools.find((t: { name: string }) => t.name === 'xron_decompress')._meta).toEqual({
      'anthropic/maxResultSizeChars': 200000,
    });
  });

  it('hasLongLineOverLimit flags lines over 1,900 chars (VS Code read_file 2,000-char cut)', () => {
    expect(hasLongLineOverLimit('')).toBe(false);
    expect(hasLongLineOverLimit('short\nlines\nonly')).toBe(false);
    expect(hasLongLineOverLimit('a'.repeat(1900))).toBe(false);
    expect(hasLongLineOverLimit('a'.repeat(1901))).toBe(true);
    expect(hasLongLineOverLimit('ok\n' + 'b'.repeat(2500) + '\nok')).toBe(true);
    expect(hasLongLineOverLimit('ok\r\n' + 'b'.repeat(1900) + '\r\nok')).toBe(false);
    expect(hasLongLineOverLimit('x'.repeat(11), 10)).toBe(true);
    expect(hasLongLineOverLimit('x'.repeat(10), 10)).toBe(false);
    expect(() => hasLongLineOverLimit('ok', Number.NaN)).toThrow(RangeError);
    expect(() => hasLongLineOverLimit('ok', -1)).toThrow(RangeError);
  });

  it('keeps @X-10m opt-in: default stringify emits no anchored delta mode', () => {
    const rows = makeGa4Rows(35);
    const def = XRON.stringify(rows, { level: 3 });
    const opt = XRON.stringify(rows, { level: 3, deltaAnchorInterval: 10, deltaMonotonicIntegersOnly: true });
    expect(def).not.toEqual(opt);
    expect(XRON.parse(def, { strictValidation: true })).toEqual(rows);
  });
});