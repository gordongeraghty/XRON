/**
 * Layer C: Substring Dictionary Compression
 *
 * Finds repeated substrings (4+ chars, 3+ occurrences) across cell values
 * and replaces them with %N references to a @P header.
 */

import { CostModel } from '../types.js';
import {
  estimateBpeStringTokens,
  estimateSubstringRefBpeTokens,
} from '../utils/token-counter.js';

export interface SubstringEntry {
  value: string;
  index: number;
  frequency: number;
}

// Bounds on the search, so a large table cannot take unbounded time or memory.
// Past them the output is still lossless, only less compressed.
const MAX_SEARCH_CHARS = 1_000_000;
const MAX_SEARCH_STEPS = 4_000_000;
const MAX_STORED_PIECES = 200_000;

/**
 * Build a substring dictionary from a 2D cell array.
 * Only considers cells that are NOT already dict refs ($N), delta (+N), or repeat (~).
 *
 * @param cells - 2D array of encoded cell values
 * @param minLength - Minimum substring length (default: 6)
 * @param minFrequency - Minimum occurrence count (default: 3)
 * @param maxEntries - Maximum dictionary entries (default: 32)
 * @returns Array of substring entries sorted by savings potential
 */
/**
 * Does this substring open and close every delimiter it contains?
 * Only balanced substrings are safe to lift out of a cell, because removing
 * them must leave the cell's remaining delimiters as splitRow expects them.
 */
function isDelimiterBalanced(s: string): boolean {
  let depth = 0;
  let quotes = 0;
  let isEscaped = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '\\' && !isEscaped) { isEscaped = true; continue; }
    if (ch === '"' && !isEscaped) {
      quotes++;
    } else if (ch === '(' || ch === '[' || ch === '{') {
      depth++;
    } else if (ch === ')' || ch === ']' || ch === '}') {
      depth--;
      if (depth < 0) return false;
    }
    isEscaped = false;
  }
  return depth === 0 && quotes % 2 === 0;
}

export function buildSubstringDictionary(
  cells: string[][],
  minLength: number = 6,
  minFrequency: number = 3,
  maxEntries: number = 32,
  costModel: CostModel = 'chars',
): SubstringEntry[] {
  // 1. Collect all eligible cell values
  const eligibleValues: string[] = [];
  let charsLeft = MAX_SEARCH_CHARS;
  for (const row of cells) {
    for (const cell of row) {
      // Skip special values
      if (!cell || cell === '-' || cell === '~' || cell.startsWith('$') || cell.startsWith('+') || (cell.startsWith('-') && /^\-\d/.test(cell))) {
        continue;
      }
      // Skip short values, and values that no longer fit in the search
      if (cell.length < minLength || cell.length > charsLeft) continue;
      charsLeft -= cell.length;
      eligibleValues.push(cell);
    }
  }

  if (eligibleValues.length < minFrequency) return [];

  // 2. Find candidate substrings using a frequency map approach
  // We use a sliding window over all values to find repeated substrings
  const substringFreq = new Map<string, number>();

  // A longer substring can be in minFrequency values only if every minLength
  // piece of it is, so count those pieces first and extend no further.
  const pieceFreq = new Map<string, number>();
  for (const val of eligibleValues) {
    const seenInValue = new Set<string>();
    for (let start = 0; start + minLength <= val.length; start++) {
      const piece = val.slice(start, start + minLength);
      if (!seenInValue.has(piece)) {
        seenInValue.add(piece);
        pieceFreq.set(piece, (pieceFreq.get(piece) ?? 0) + 1);
      }
    }
  }

  let stepsLeft = MAX_SEARCH_STEPS;
  for (const val of eligibleValues) {
    // Track which substrings we've seen in THIS value (avoid double-counting)
    const seenInValue = new Set<string>();

    // common[i]: the minLength piece at i is frequent enough
    const common: boolean[] = [];
    for (let i = 0; i + minLength <= val.length; i++) {
      common.push(pieceFreq.get(val.slice(i, i + minLength))! >= minFrequency);
    }

    for (let start = 0; start < val.length; start++) {
      for (let len = minLength; len <= Math.min(val.length - start, 50); len++) {
        // Stop at the first rare piece that the substring would take in
        if (!common[start + len - minLength] || stepsLeft === 0) break;
        stepsLeft--;
        const sub = val.slice(start, start + len);
        if (!seenInValue.has(sub)) {
          seenInValue.add(sub);
          const freq = substringFreq.get(sub);
          if (freq !== undefined) substringFreq.set(sub, freq + 1);
          else if (substringFreq.size < MAX_STORED_PIECES) substringFreq.set(sub, 1);
        }
      }
    }
  }

  // 3. Filter by minimum frequency
  const candidates: Array<{ value: string; frequency: number; savings: number }> = [];
  for (const [sub, freq] of substringFreq) {
    if (freq < minFrequency) continue;

    // A substring is replaced by "%N;" in the cell, so lifting one that
    // contains an unmatched bracket or quote hides that delimiter from
    // splitRow — which runs BEFORE substring refs are expanded and relies on
    // them to find field boundaries. Lifting "B(city" out of "B(city0, c0)"
    // left a stray ")" that drove the depth negative and swallowed the
    // separator for the rest of the row.
    if (!isDelimiterBalanced(sub)) continue;

    // The @P header is a comma-separated list whose entries are trimmed on the
    // way back in, so a substring with leading or trailing whitespace cannot
    // survive its own header: "has space " came back as "has space", and every
    // cell referencing it lost the gap ("has space 18" -> "has space18").
    if (sub !== sub.trim()) continue;

    // Cells are matched after every "%" is doubled, and the entry is put back as
    // written, so one holding "%" would split a "%%" pair or double the sign.
    if (sub.includes('%')) continue;

    // Half of a surrogate pair is destroyed when the text is written as UTF-8
    if (/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/.test(sub)) continue;

    // Calculate savings: each occurrence saves (sub.length - refLength) chars
    // refLength is "%N;" = 3 chars for single digit, 4 for double digit (semicolon delimiter)
    const refLength = 3 + (candidates.length >= 10 ? 1 : 0);
    const savingsPerOccurrence = sub.length - refLength;
    if (savingsPerOccurrence <= 0) continue;

    // Header cost: "@P: " + value + (", " if not first entry)
    // We'll compute this more precisely later
    candidates.push({ value: sub, frequency: freq, savings: savingsPerOccurrence * freq });
  }

  // 4. Sort by total savings (descending)
  candidates.sort((a, b) => b.savings - a.savings);

  // 5. Remove overlapping substrings — if "example.com" is selected, skip "@example.com" etc.
  // A substring is redundant if it's contained within an already-selected entry
  const selected: SubstringEntry[] = [];
  const selectedValues = new Set<string>();

  for (const candidate of candidates) {
    if (selected.length >= maxEntries) break;

    // Check if this substring is a substring of an already-selected entry
    // or if an already-selected entry is a substring of this one
    let isRedundant = false;
    for (const existing of selectedValues) {
      if (existing.includes(candidate.value) || candidate.value.includes(existing)) {
        isRedundant = true;
        break;
      }
    }
    if (isRedundant) continue;

    // Verify net savings including header cost
    if (costModel === 'tokens') {
      const subTokens = estimateBpeStringTokens(candidate.value);
      const refTokens = estimateSubstringRefBpeTokens(selected.length);
      if (subTokens <= refTokens) continue;
      const totalTokenSavings = (subTokens - refTokens) * candidate.frequency;
      const headerTokenCost = subTokens + 2; // value + ", "
      if (totalTokenSavings <= headerTokenCost) continue;
    } else {
      const headerCost = candidate.value.length + 4; // rough: entry length + ", " + overhead
      if (candidate.savings <= headerCost) continue;
    }

    selected.push({
      value: candidate.value,
      index: selected.length,
      frequency: candidate.frequency,
    });
    selectedValues.add(candidate.value);
  }

  return selected;
}

/**
 * What splitRow knows after reading this text: inside quotes or not, bracket
 * depth, and whether a backslash is waiting to escape the next character.
 */
function splitState(s: string): string {
  let inQuotes = false;
  let depth = 0;
  let isEscaped = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '\\' && !isEscaped) { isEscaped = true; continue; }
    if (ch === '"' && !isEscaped) {
      inQuotes = !inQuotes;
    } else if (!inQuotes && (ch === '(' || ch === '[' || ch === '{')) {
      depth++;
    } else if (!inQuotes && (ch === ')' || ch === ']' || ch === '}')) {
      depth--;
    }
    isEscaped = false;
  }
  return `${inQuotes},${depth},${isEscaped}`;
}

/**
 * Apply substring dictionary references to a 2D cell array.
 * For each cell, find the first matching substring and replace it with %N.
 * Only ONE replacement per cell (no nested refs).
 *
 * Before substitution, any existing literal `%` characters are escaped to `%%`
 * so that expansion can distinguish refs from literals.
 */
export function applySubstringRefs(
  cells: string[][],
  substringDict: SubstringEntry[],
): string[][] {
  if (substringDict.length === 0) return cells;

  // Sort entries by value length descending — match longest first
  const sorted = [...substringDict].sort((a, b) => b.value.length - a.value.length);

  const result = new Array<string[]>(cells.length);

  for (let i = 0; i < cells.length; i++) {
    const row = cells[i];
    const newRow = new Array<string>(row.length);

    for (let j = 0; j < row.length; j++) {
      const cell = row[j];

      // Skip special values
      if (!cell || cell === '-' || cell === '~') {
        newRow[j] = cell;
        continue;
      }

      // No substitution in references and deltas. Plain text can also start this
      // way, after a column template, and the decoder halves every "%%".
      if (cell.startsWith('$') || cell.startsWith('+')) {
        newRow[j] = cell.replace(/%/g, '%%');
        continue;
      }

      // Escape existing literal % → %% before any substitution
      let escaped = cell;
      if (cell.indexOf('%') !== -1) {
        escaped = cell.replace(/%/g, '%%');
      }

      // Try each substring entry (longest first)
      let replaced = false;
      for (const entry of sorted) {
        const idx = escaped.indexOf(entry.value);
        // A substring can be balanced on its own and still not in its cell, where
        // some of its brackets sit inside quotes. Skip it if the row would then
        // split differently.
        if (idx !== -1 &&
          splitState(escaped.slice(0, idx + entry.value.length)) ===
          splitState(`${escaped.slice(0, idx)}%${entry.index};`)) {
          // Replace the FIRST occurrence only — use %N; format (semicolon-terminated)
          // to prevent ambiguity when the next character after the ref is a digit
          newRow[j] = escaped.slice(0, idx) + '%' + entry.index + ';' + escaped.slice(idx + entry.value.length);
          replaced = true;
          break;
        }
      }

      if (!replaced) {
        newRow[j] = escaped;
      }
    }
    result[i] = newRow;
  }

  return result;
}

/**
 * Expand substring dictionary references in a 2D cell array.
 * Replaces %N with the corresponding substring value, then unescapes
 * %% back to literal %.
 */
export function expandSubstringRefs(
  cells: string[][],
  substringDict: SubstringEntry[],
  charge?: (length: number) => void,
): string[][] {
  if (substringDict.length === 0) return cells;

  // Build lookup: index → value
  const lookup = new Map<number, string>();
  for (const entry of substringDict) {
    lookup.set(entry.index, entry.value);
  }

  const result = new Array<string[]>(cells.length);
  const sentinel = '\x00PCNT\x00';
  const sentinelRegex = new RegExp(sentinel, 'g');

  for (let i = 0; i < cells.length; i++) {
    const row = cells[i];
    const newRow = new Array<string>(row.length);
    for (let j = 0; j < row.length; j++) {
      const cell = row[j];
      if (!cell || cell.indexOf('%') === -1) {
        newRow[j] = cell;
        continue;
      }

      // Step 1: Temporarily replace escaped %% with a sentinel
      let res = cell.replace(/%%/g, sentinel);

      // Step 2: Expand %N; references (semicolon-terminated)
      res = res.replace(/%(\d+);/g, (match, indexStr) => {
        const index = parseInt(indexStr, 10);
        const value = lookup.get(index);
        if (value === undefined) return match; // Keep original if not found
        charge?.(value.length); // before the string grows
        return value;
      });

      // Step 3: Restore sentinel → literal %
      res = res.replace(sentinelRegex, '%');

      newRow[j] = res;
    }
    result[i] = newRow;
  }
  return result;
}
