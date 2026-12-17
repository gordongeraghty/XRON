/**
 * Token counting utilities for analysis, benchmarking, and BPE cost modelling.
 */

import { TokenizerProfile } from '../types.js';
import { estimateTokens } from '../pipeline/tokenizer-opt.js';

/**
 * Synchronous token estimation (no external tokenizer required).
 */
export function estimateTokenCount(
  text: string,
  tokenizer: TokenizerProfile = 'o200k_base',
): number {
  return estimateTokens(text, tokenizer);
}

/**
 * Zero-dependency BPE token estimator for single string values.
 * Prevents dictionary (@D) and substring (@P) layers from replacing 1-token
 * words (e.g. "Sales", "Engineering") with 2-token "$0" or 3-token "%0;" refs.
 */
export function estimateBpeStringTokens(val: string): number {
  if (!val) return 0;
  const parts = val.match(/[A-Z]?[a-z]+|[A-Z]+(?![a-z])|\d{1,3}|[^A-Za-z0-9]/g);
  if (!parts) return Math.max(1, Math.ceil(val.length / 4));
  let total = 0;
  for (const p of parts) {
    if (/^[A-Za-z]+$/.test(p)) {
      total += p.length <= 11 ? 1 : Math.ceil(p.length / 7);
    } else {
      total += 1;
    }
  }
  return total;
}

/**
 * Zero-dependency BPE token estimator for numeric literals and "+N" / "-N" deltas.
 * In o200k_base / cl100k_base, unsigned integers split into 1-3 digit tokens, while
 * leading "+" or "-" adds 1 full token. Thus "+1" (2 tokens) costs MORE than "245" (1 token),
 * and "+1000" (3 tokens) costs MORE than "51000" (2 tokens).
 */
export function estimateBpeNumberTokens(raw: string | number | bigint): number {
  const s = typeof raw === 'bigint' ? `${raw}n` : String(raw);
  const hasSign = s.startsWith('+') || s.startsWith('-');
  const hasBigIntSuffix = s.endsWith('n');
  const body = s.slice(hasSign ? 1 : 0, hasBigIntSuffix ? -1 : undefined);
  const dotIdx = body.indexOf('.');
  const signTokens = hasSign ? 1 : 0;
  const suffixTokens = hasBigIntSuffix ? 1 : 0;
  if (dotIdx === -1) {
    return signTokens + Math.ceil(Math.max(1, body.length) / 3) + suffixTokens;
  }
  const intPart = body.slice(0, dotIdx);
  const fracPart = body.slice(dotIdx + 1);
  return (
    signTokens +
    Math.ceil(Math.max(1, intPart.length) / 3) +
    1 +
    Math.ceil(Math.max(1, fracPart.length) / 3) +
    suffixTokens
  );
}

/**
 * Cost of a dictionary reference ($0..$Z = 2 tokens; $00..$ZZ = 2-3 tokens).
 */
export function estimateDictRefBpeTokens(index: number): number {
  return index < 62 ? 2 : 3;
}

/**
 * Cost of a substring reference (%0;..%999; = 3 tokens; %1000;+ = 4 tokens).
 */
export function estimateSubstringRefBpeTokens(index: number): number {
  return index < 1000 ? 3 : 4;
}

/**
 * Try exact BPE token counting via optional gpt-tokenizer or tiktoken,
 * returning both count and mode ('exact' | 'estimated').
 */
export async function countTokensWithMode(
  text: string,
  profile: TokenizerProfile = 'o200k_base',
): Promise<{ tokens: number; mode: 'exact' | 'estimated' }> {
  try {
    const pkg =
      profile === 'o200k_base'
        ? 'gpt-tokenizer/encoding/o200k_base'
        : 'gpt-tokenizer/encoding/cl100k_base';
    const mod = (await import(/* @vite-ignore */ pkg)) as {
      encode: (input: string) => number[];
    };
    return { tokens: mod.encode(text).length, mode: 'exact' };
  } catch {
    // Fall through to optional tiktoken peer dependency
  }
  try {
    const tiktokenPkg = 'tiktoken';
    const tiktoken = (await import(/* @vite-ignore */ tiktokenPkg)) as {
      encoding_for_model: (model: string) => {
        encode: (input: string) => Uint32Array | number[];
        free: () => void;
      };
    };
    const enc = tiktoken.encoding_for_model(profile === 'o200k_base' ? 'gpt-4o' : 'gpt-4');
    const tokens = enc.encode(text).length;
    enc.free();
    return { tokens, mode: 'exact' };
  } catch {
    return { tokens: estimateTokens(text, profile), mode: 'estimated' };
  }
}
