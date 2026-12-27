/**
 * buildSubstringDictionary as it was in 0.7.1: every piece of every cell is
 * counted. The reference for the faster search, which must return the same
 * entries for input below its limits.
 */
import { CostModel } from '../../../src/types.js';
import {
  estimateBpeStringTokens,
  estimateSubstringRefBpeTokens,
} from '../../../src/utils/token-counter.js';
import type { SubstringEntry } from '../../../src/pipeline/substring-dict.js';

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

export function referenceSubstringDictionary(
  cells: string[][],
  minLength: number = 6,
  minFrequency: number = 3,
  maxEntries: number = 32,
  costModel: CostModel = 'chars',
): SubstringEntry[] {
  // 1. Collect all eligible cell values
  const eligibleValues: string[] = [];
  for (const row of cells) {
    for (const cell of row) {
      // Skip special values
      if (!cell || cell === '-' || cell === '~' || cell.startsWith('$') || cell.startsWith('+') || (cell.startsWith('-') && /^\-\d/.test(cell))) {
        continue;
      }
      // Skip short values
      if (cell.length < minLength) continue;
      eligibleValues.push(cell);
    }
  }

  if (eligibleValues.length < minFrequency) return [];

  // 2. Find candidate substrings using a frequency map approach
  // We use a sliding window over all values to find repeated substrings
  const substringFreq = new Map<string, number>();

  for (const val of eligibleValues) {
    // Track which substrings we've seen in THIS value (avoid double-counting)
    const seenInValue = new Set<string>();

    for (let start = 0; start < val.length; start++) {
      for (let len = minLength; len <= Math.min(val.length - start, 50); len++) {
        const sub = val.slice(start, start + len);
        if (!seenInValue.has(sub)) {
          seenInValue.add(sub);
          substringFreq.set(sub, (substringFreq.get(sub) ?? 0) + 1);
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
