/**
 * XRON: Extensible Reduced Object Notation
 * Core type definitions
 */

/** Compression level */
export type XronLevel = 1 | 2 | 3;

/**
 * Level or 'auto'.
 * When 'auto', XRON analyses the data characteristics and picks the level that
 * gives the best token reduction without wasting overhead on compression
 * layers that won't activate (e.g. dictionary on data with no repetition).
 */
export type XronLevelOrAuto = XronLevel | 'auto';

/** Supported BPE tokenizer profiles */
export type TokenizerProfile = 'o200k_base' | 'cl100k_base' | 'claude';

/** Cost model used when deciding whether dictionary, delta, or substring layers activate */
export type CostModel = 'chars' | 'tokens';

/** Serialization options */
export interface XronOptions {
  /**
   * Compression level.
   * - `1` — Human-readable: schema extraction + positional streaming (~55–65% reduction)
   * - `2` — Compact: adds dictionary encoding + type compaction (~65–75% reduction)
   * - `3` — Maximum: adds delta + repeat encoding (~70–80% reduction)
   * - `'auto'` — Adaptive: analyses data and picks the optimal level automatically.
   *              Uses `minCompressSize` to skip compression for tiny payloads.
   * Default: `2`
   */
  level?: XronLevelOrAuto;
  /** Tokenizer profile for Level 3 optimization. Default: 'o200k_base' */
  tokenizer?: TokenizerProfile;
  /** Indentation width for Level 1 nested objects. Default: 2 */
  indent?: number;
  /** Maximum dictionary entries for Level 2+. Default: 1024. Max supported: 3906 (base-62). */
  maxDictSize?: number;
  /** Minimum occurrences to enable delta encoding. Default: 3 */
  deltaThreshold?: number;
  /** Minimum string length for dictionary inclusion. Default: 2 */
  minDictValueLength?: number;
  /** Minimum frequency for dictionary inclusion. Default: 2 */
  minDictFrequency?: number;
  /**
   * Minimum JSON byte size before XRON compression is attempted.
   * Payloads below this threshold are returned as plain JSON (level 'auto')
   * or as XRON L1 (fixed levels), because the header overhead exceeds the savings.
   *
   * Only applies when `level` is `'auto'`. Ignored for fixed levels 1–3.
   * Default: `0` (always compress).
   *
   * Recommended: `150` for typical LLM prompt assembly use cases.
   */
  minCompressSize?: number;
  /**
   * Maximum structural depth for arrays and objects to prevent stack overflow.
   * Default: `64`
   */
  maxDepth?: number;
  /**
   * When `true`, throw an `Error` on data integrity issues (checksum mismatch,
   * cardinality mismatch, anonymous array row count mismatch).
   * When `false` (default), log a `console.warn` and continue parsing.
   */
  strictValidation?: boolean;
  /**
   * Cost model for dictionary (`@D`), delta (`@X`), and substring (`@P`) layers.
   * - `'chars'` (default for fixed levels 1-3): character-length savings heuristic.
   * - `'tokens'` (used automatically in `level: 'auto'`): zero-dependency BPE token cost model.
   */
  costModel?: CostModel;
  /**
   * Periodic literal anchor interval for Level 3 delta encoding (`@X-10m`).
   * `0` disables periodic re-anchoring (default). `10` re-emits literal anchor values every 10 rows.
   * Decode anchored documents with 0.7.0 or later: older versions misread anchored date columns.
   */
  deltaAnchorInterval?: number;
  /**
   * When `true`, Level 3 delta-encodes a numeric column only if every value is an integer (or BigInt)
   * and the column never changes direction (repeated values are allowed). Volatile financial floats
   * stay literal (eligible for `~` repeat markers). Date columns are not affected by this option.
   */
  deltaMonotonicIntegersOnly?: boolean;
}

/** Analysis result showing compression metrics */
export interface XronAnalysis {
  /** Token count for JSON.stringify output */
  inputTokens: number;
  /** Token count for XRON output */
  outputTokens: number;
  /** Whether token counts are exact (via gpt-tokenizer/tiktoken) or estimated */
  tokenMode?: 'exact' | 'estimated';
  /** Percentage reduction (0-100) */
  reduction: number;
  /** Number of schemas extracted */
  schemas: number;
  /** Number of dictionary entries */
  dictEntries: number;
  /** Number of columns with delta encoding applied */
  deltaColumns: number;
  /** Per-level breakdown */
  breakdown: {
    level1Tokens: number;
    level2Tokens: number;
    level3Tokens: number;
  };
}

/** Internal schema definition */
export interface SchemaDefinition {
  /** Short schema name (A, B, C, ... Z, A0, B0, ...) */
  name: string;
  /** Full schema name for Level 1 (e.g., 'User', 'Address') */
  fullName: string;
  /** Ordered list of property keys */
  fields: string[];
  /** Signature for matching: sorted keys joined by comma */
  signature: string;
  /** Number of instances found */
  frequency: number;
  /** Nested schema references (field index → schema name) */
  nestedSchemas: Map<number, string>;
  /** Field type hints (field index → detected type) for lossless round-tripping */
  fieldTypes: Map<number, 'boolean' | 'number' | 'string' | 'null' | 'date' | 'mixed' | 'bigint'>;
}

/** Internal dictionary entry */
export interface DictionaryEntry {
  /** Original string value */
  value: string;
  /** Dictionary index (0-based) */
  index: number;
  /** Number of occurrences in data */
  frequency: number;
  /** Estimated token savings per occurrence */
  savings: number;
}

/** Delta encoding metadata for a column */
export interface DeltaColumnInfo {
  /** Column index in the schema */
  columnIndex: number;
  /** Type of delta: 'numeric' | 'temporal' */
  type: 'numeric' | 'temporal';
  /** Whether all deltas are constant */
  isConstant: boolean;
  /** The constant delta value (if isConstant) */
  constantDelta: number | bigint | null;
  /** Whether the column contains BigInt values */
  isBigInt?: boolean;
}

/** Internal representation of parsed XRON structure */
export interface XronDocument {
  version: XronLevel;
  schemas: Map<string, SchemaDefinition>;
  dictionary: string[];
  data: any;
}

/** Default options */
export const DEFAULT_OPTIONS: Required<XronOptions> = {
  level: 2,
  tokenizer: 'o200k_base',
  indent: 2,
  maxDictSize: 1024,
  deltaThreshold: 3,
  minDictValueLength: 2,
  minDictFrequency: 2,
  minCompressSize: 0,
  maxDepth: 64,
  strictValidation: false,
  costModel: 'chars',
  deltaAnchorInterval: 0,
  deltaMonotonicIntegersOnly: false,
};
