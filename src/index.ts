/**
 * XRON: Extensible Reduced Object Notation
 *
 * A lossless data serialization format achieving up to 80% token reduction
 * for LLM contexts. Combines schema extraction, positional streaming,
 * dictionary encoding, delta compression, and tokenizer alignment.
 *
 * @example
 * ```typescript
 * import { XRON } from 'xron-format';
 *
 * const data = [
 *   { id: 1, name: 'Alice', dept: 'Sales' },
 *   { id: 2, name: 'Bob', dept: 'Engineering' },
 *   { id: 3, name: 'Carol', dept: 'Sales' },
 * ];
 *
 * // Serialize to XRON (Level 2 by default)
 * const xron = XRON.stringify(data);
 * // Output:
 * // @v2
 * // @S A: id, name, dept
 * // @D: Sales
 * // @N3 A
 * // 1, Alice, $0
 * // 2, Bob, Engineering
 * // 3, Carol, $0
 *
 * // Parse back to objects (lossless)
 * const restored = XRON.parse(xron);
 * // restored deep-equals data
 *
 * // Analyze compression metrics
 * const stats = await XRON.analyze(data);
 * // { inputTokens: 85, outputTokens: 28, reduction: 67, ... }
 * ```
 *
 * @module xron-format
 */

import { stringify, stringifyStream } from './stringify.js';
import { parse, parseStream } from './parse.js';
import {
  XronOptions,
  XronLevel,
  XronLevelOrAuto,
  XronAnalysis,
  TokenizerProfile,
  CostModel,
  DEFAULT_OPTIONS,
} from './types.js';
import { countTokensWithMode } from './utils/token-counter.js';
import { parseDictHeader, parseDeltaColumnsHeader } from './format/header.js';
import { assessData, assessDataExact, XronRecommendation } from './pipeline/adaptive.js';

/**
 * Analyze compression metrics for a given data value.
 * Shows token counts at each level and overall reduction.
 */
async function analyze(
  value: any,
  options?: XronOptions,
): Promise<XronAnalysis> {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const tokenizer = opts.tokenizer;

  // Get JSON baseline
  const breakdownCostModel = options?.costModel ?? (opts.level === 'auto' ? 'tokens' : opts.costModel);
  const jsonStr = JSON.stringify(value);
  const l1Str = stringify(value, { ...opts, level: 1 });
  const l2Str = stringify(value, { ...opts, level: 2, costModel: breakdownCostModel });
  const l3Str = stringify(value, { ...opts, level: 3, costModel: breakdownCostModel });
  const chosenStr = stringify(value, opts);

  const [inRes, l1Res, l2Res, l3Res, outRes] = await Promise.all([
    countTokensWithMode(jsonStr, tokenizer),
    countTokensWithMode(l1Str, tokenizer),
    countTokensWithMode(l2Str, tokenizer),
    countTokensWithMode(l3Str, tokenizer),
    countTokensWithMode(chosenStr, tokenizer),
  ]);

  // Count schemas and dictionary entries from Level 2 output
  const l2Lines = l2Str.split('\n');
  const schemas = l2Lines.filter(l => l.startsWith('@S ')).length;
  const dictLine = l2Lines.find(l => l.startsWith('@D'));
  const dictEntries = dictLine ? (parseDictHeader(dictLine)?.length ?? 0) : 0;

  // Count delta columns from Level 3 @X: header
  const l3Lines = l3Str.split('\n');
  const deltaLine = l3Lines.find(l => l.startsWith('@X'));
  const deltaColumns = deltaLine ? (parseDeltaColumnsHeader(deltaLine)?.length ?? 0) : 0;

  const reduction = inRes.tokens > 0
    ? Math.round((1 - outRes.tokens / inRes.tokens) * 100)
    : 0;

  return {
    inputTokens: inRes.tokens,
    outputTokens: outRes.tokens,
    tokenMode: inRes.mode,
    reduction,
    schemas,
    dictEntries,
    deltaColumns,
    breakdown: {
      level1Tokens: l1Res.tokens,
      level2Tokens: l2Res.tokens,
      level3Tokens: l3Res.tokens,
    },
  };
}

/**
 * Synchronously recommend the optimal compression level for a given value.
 *
 * Unlike `analyze()` (which actually serialises at every level), `recommend()`
 * uses a lightweight heuristic pass (~1–5 ms on typical payloads) to explain
 * *why* a level would or would not be beneficial without running the full
 * compression pipeline.
 *
 * Use this to:
 * - Understand why 'auto' mode chose a particular level.
 * - Surface compression trade-offs to end users.
 * - Decide whether to pass a hard-coded level or use 'auto'.
 *
 * @example
 * ```typescript
 * const rec = XRON.recommend({ id: 1, name: 'Alice' });
 * console.log(rec.recommendedLevel); // 1
 * console.log(rec.reason); // 'Payload is very small (30B)...'
 * console.log(rec.caveats);
 * ```
 */
function recommend(value: any, options?: XronOptions): XronRecommendation {
  return assessData(value, options);
}

/**
 * The XRON namespace — main entry point for the library.
 */
export const XRON = {
  /**
   * Serialize a JavaScript value to XRON format.
   * Pass `{ level: 'auto' }` to let XRON pick the optimal level.
   */
  stringify,
  /** Parse an XRON string back to its original JavaScript value (lossless). */
  parse,
  stringifyStream,
  parseStream,
  /** Async: measure actual token counts at every level and return metrics. */
  analyze,
  /**
   * Sync: lightweight heuristic analysis — recommends a level and explains
   * why each compression layer will or won't activate. No serialisation performed.
   */
  recommend,
};

// Named exports for tree-shaking
export { stringify, parse, analyze, recommend, stringifyStream, parseStream };

// Type re-exports
export type {
  XronOptions,
  XronLevel,
  XronLevelOrAuto,
  XronAnalysis,
  XronRecommendation,
  TokenizerProfile,
  CostModel,
};
