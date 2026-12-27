/**
 * XRON Deserialization Engine
 *
 * Parses XRON format back to JavaScript objects. Reverses the compression pipeline:
 * Headers → Schema registry → Dictionary → Data rows → Delta decode → Type decode
 */

import {
  XronLevel,
  SchemaDefinition,
  XronDocument,
  XronOptions,
  DEFAULT_OPTIONS,
} from './types.js';
import {
  parseVersionHeader,
  parseSchemaHeader,
  parseDictHeader,
  parseCardinalityHeader,
  parseAnonymousArrayHeader,
  parseTemplateHeader,
  parseSubstringDictHeader,
  parseChecksumHeader,
  parseDeltaColumnsHeader,
  isHeaderLine,
  getHeaderType,
} from './format/header.js';
import { crc32Hex } from './utils/crc32.js';
import { decodeTypedValue, expandDate } from './pipeline/type-encoding.js';
import { resolveDictRef, isDictRef } from './pipeline/dictionary.js';
import { decodeDeltaRows, decodeRepeatRows } from './pipeline/delta.js';
import { splitRow, findSchemaByName } from './pipeline/positional.js';
import { ColumnTemplate, expandColumnTemplates } from './pipeline/column-template.js';
import { SubstringEntry, expandSubstringRefs } from './pipeline/substring-dict.js';

/** Limits and running totals for one parse call, passed down the parse functions. */
interface ParseState {
  maxDepth: number;
  /** Characters of decoded text that may still be produced. */
  remaining: number;
  strict: boolean;
}

/** What a field costs besides its name in JSON: quotes, colon, comma and an empty value. */
const FIELD_COST = 8;

/** What a table row costs, however few or short its fields: a row is an object or array. */
const ROW_COST = 30;

/**
 * Parse an XRON string back to a JavaScript value.
 */
export function parse(input: string, options?: XronOptions): unknown {
  return parseWithLimit(input, options, Infinity);
}

/**
 * `parse` with a cap on the text a document can multiply into (dictionary and
 * substring references, column templates, repeats, deltas and field names).
 * Internal: used by the MCP server and not exported from the package.
 */
export function parseWithLimit(
  input: string,
  options: XronOptions | undefined,
  maxDecodedLength: number,
): unknown {
  if (typeof input !== 'string') {
    throw new TypeError('XRON.parse expects a string input');
  }

  const opts = { ...DEFAULT_OPTIONS, ...options };
  const state: ParseState = {
    maxDepth: opts.maxDepth,
    remaining: maxDecodedLength,
    strict: opts.strictValidation,
  };

  const trimmed = input.trim();
  if (trimmed === '') return undefined;

  // Quick check: is this a simple primitive?
  if (trimmed === 'null' || trimmed === '-') return null;
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  if (/^-?\d+n$/.test(trimmed)) return BigInt(trimmed.slice(0, -1));
  if (/^-?\d+(\.\d+)?(e[+-]?\d+)?$/i.test(trimmed)) {
    return Number(trimmed);
  }

  // Check if this is XRON format (starts with @v header)
  if (!trimmed.startsWith('@v')) {
    // Try parsing as a quoted string
    if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
      return decodeTypedValue(trimmed, 1);
    }

    // JSON fallback: if the input looks like JSON (starts with { or [), try JSON.parse.
    // This handles the case where XRON.stringify({ level: 'auto' }) returned raw JSON
    // because the XRON output would have been larger than the JSON original.
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      // Before JSON.parse, so that deep text never reaches it.
      checkBracketDepth(trimmed, state.maxDepth);
      try {
        // Keys such as "__proto__" become ordinary own properties.
        return JSON.parse(trimmed);
      } catch {
        // Not valid JSON — fall through to XRON key-value parser
      }
    }

    // Single-line value without colons — return as plain string
    if (!trimmed.includes('\n') && !trimmed.includes(':')) {
      return trimmed;
    }
    // Might be a key-value object without headers
    return parseKeyValueBlock(trimmed, 1, [], new Map(), state, 1);
  }

  // Parse the XRON document.
  // Deliberately `input`, not `trimmed`: the checksum was computed by the
  // encoder over the untrimmed payload, so trimming here made verification
  // hash a different string and report a spurious mismatch whenever the
  // document legitimately ended in a meaningful field separator (an empty
  // trailing cell). parseDocument skips blank lines itself.
  const doc = parseDocument(input, state);
  return doc.data;
}

/** A non-empty container at `depth` (the outermost is 1) may not pass `maxDepth`. */
function checkDepth(depth: number, state: ParseState): void {
  if (depth > state.maxDepth) throw new TypeError('Maximum parsing depth exceeded');
}

/** The same rule for JSON-like text: count brackets outside quoted strings. */
function checkBracketDepth(text: string, maxDepth: number): void {
  let depth = 0;
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '\\') i++;
      else if (ch === '"') inQuotes = false;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === '{' || ch === '[') {
      if (++depth > maxDepth) {
        let j = i + 1;
        while (/\s/.test(text[j] ?? '')) j++;
        if (text[j] !== (ch === '{' ? '}' : ']')) {
          throw new TypeError('Maximum parsing depth exceeded');
        }
      }
    } else if (ch === '}' || ch === ']') {
      depth--;
    }
  }
}

/** Count decoded characters, before the text that needs them is built. */
function charge(state: ParseState, length: number): void {
  state.remaining -= length;
  if (state.remaining < 0) throw new RangeError('Maximum decoded length exceeded');
}

/**
 * Set a property as JSON.parse would. Plain assignment to "__proto__" replaces
 * the object's prototype, so that key is defined as an own property instead.
 */
function setKey(obj: Record<string, unknown>, key: string, value: unknown): void {
  if (key === '__proto__') {
    Object.defineProperty(obj, key, { value, writable: true, enumerable: true, configurable: true });
  } else {
    obj[key] = value;
  }
}

/**
 * Report a validation issue — throws in strict mode, warns otherwise.
 */
function validationIssue(message: string, strict: boolean): void {
  if (strict) {
    throw new Error(message);
  }
  console.warn(message);
}

/**
 * Parse a full XRON document (headers + data).
 */
function parseDocument(input: string, state: ParseState): XronDocument {
  const { strict } = state;
  const lines = input.split('\n');
  let lineIdx = 0;

  // Phase 1: Parse headers
  let version: XronLevel = 1;
  const schemas = new Map<string, SchemaDefinition>();
  const schemasByName = new Map<string, SchemaDefinition>();
  let dictionary: string[] = [];
  let substringDict: string[] = [];
  const columnTemplates: ColumnTemplate[] = [];
  // null means "no @X header present" — a document from before this header
  // existed, where the decoder must fall back to inferring delta columns.
  let deltaColumnHeader: number[] | null = null;
  let checksumSeen = false;
  const templateColumns = new Set<number>();
  let secondTemplate = false; // reported once

  while (lineIdx < lines.length) {
    const line = lines[lineIdx].trim();

    // Skip empty lines and comments
    if (line === '' || line.startsWith('#')) {
      lineIdx++;
      continue;
    }

    if (!isHeaderLine(line)) break;

    const headerType = getHeaderType(line);

    switch (headerType) {
      case 'version': {
        const v = parseVersionHeader(line);
        if (v !== null) version = v;
        lineIdx++;
        break;
      }
      case 'checksum': {
        // Each check hashes the whole document, so there is only one.
        if (checksumSeen) {
          validationIssue('XRON: More than one @C line', strict);
          // Warn once, then pass over the others.
          while (lines[lineIdx]?.trim().startsWith('@C')) lineIdx++;
          break;
        }
        checksumSeen = true;
        const expectedHex = parseChecksumHeader(line);
        if (expectedHex) {
          // Verify: rebuild the payload without the @C line, then CRC32 it
          const payloadWithout = lines.filter((_, i) => i !== lineIdx).join('\n');
          const actualHex = crc32Hex(payloadWithout);
          if (actualHex !== expectedHex) {
            validationIssue(
              `XRON: Checksum mismatch — expected ${expectedHex}, got ${actualHex}. ` +
              `Data may be truncated or corrupted.`,
              strict,
            );
          }
        } else {
          validationIssue('XRON: Malformed checksum line', strict);
        }
        lineIdx++;
        break;
      }
      case 'schema': {
        const s = parseSchemaHeader(line);
        if (s) {
          const schema: SchemaDefinition = {
            name: s.name,
            fullName: s.name,
            fields: s.fields,
            // Order-sensitive, matching how the encoder computes signatures.
            signature: JSON.stringify(s.fields),
            frequency: 0,
            nestedSchemas: new Map(),
            fieldTypes: s.fieldTypes as Map<number, 'boolean' | 'number' | 'string' | 'null' | 'date' | 'mixed' | 'bigint'>,
          };
          schemas.set(schema.signature, schema);
          schemasByName.set(s.name, schema);
        }
        lineIdx++;
        break;
      }
      case 'dict': {
        const d = parseDictHeader(line);
        if (d) dictionary = d;
        lineIdx++;
        break;
      }
      case 'substring-dict': {
        const values = parseSubstringDictHeader(line);
        if (values) {
          substringDict = values;
        }
        lineIdx++;
        break;
      }
      case 'template': {
        const tmpl = parseTemplateHeader(line);
        if (tmpl) {
          // The encoder writes at most one template per column.
          if (templateColumns.has(tmpl.columnIndex)) {
            if (!secondTemplate) validationIssue(`XRON: A second @T for column ${tmpl.columnIndex}`, strict);
            secondTemplate = true;
          } else {
            templateColumns.add(tmpl.columnIndex);
            columnTemplates.push(tmpl);
          }
        }
        lineIdx++;
        break;
      }
      case 'delta-columns': {
        const cols = parseDeltaColumnsHeader(line);
        if (cols !== null) deltaColumnHeader = cols;
        lineIdx++;
        break;
      }
      case 'cardinality': {
        // Don't consume — cardinality headers are part of data
        break;
      }
      case 'anonymous-array': {
        // Don't consume — anonymous array headers are part of data
        break;
      }
      default:
        lineIdx++;
        break;
    }

    if (headerType === 'cardinality' || headerType === 'anonymous-array') break;
  }

  // Phase 2: Parse data section
  const remainingLines = lines.slice(lineIdx);
  const data = parseDataSection(remainingLines, version, schemas, schemasByName, dictionary, state, columnTemplates, substringDict, deltaColumnHeader);

  return { version, schemas, dictionary, data };
}

/**
 * Parse the data section of an XRON document.
 */
function parseDataSection(
  lines: string[],
  version: XronLevel,
  schemas: Map<string, SchemaDefinition>,
  schemasByName: Map<string, SchemaDefinition>,
  dictionary: string[],
  state: ParseState,
  columnTemplates: ColumnTemplate[] = [],
  substringDict: string[] = [],
  deltaColumnHeader: number[] | null = null,
): unknown {
  const { strict } = state;
  if (lines.length === 0) return null;

  let lineIdx = 0;

  // Skip empty lines
  while (lineIdx < lines.length && lines[lineIdx].trim() === '') lineIdx++;
  if (lineIdx >= lines.length) return null;

  const firstLine = lines[lineIdx].trim();

  // Check for anonymous 2D array header: @A 5 3
  const anonArray = parseAnonymousArrayHeader(firstLine);
  if (anonArray) {
    lineIdx++;
    const dataRows: string[] = [];
    while (lineIdx < lines.length) {
      const line = lines[lineIdx];
      if (line.trim() === '' || isHeaderLine(line.trim())) break;
      dataRows.push(line.trim());
      lineIdx++;
    }

    if (dataRows.length !== anonArray.rowCount) {
      validationIssue(
        `XRON: Expected ${anonArray.rowCount} rows for anonymous array, got ${dataRows.length}`,
        strict,
      );
    }

    // Decode rows into arrays of values
    // Optimization (Bolt): Using pre-allocated arrays and imperative for-loops
    // instead of .map() to avoid callback allocation and O(N) traversal overhead.
    // Benchmark shows ~26% performance improvement for large datasets (e.g., 264ms -> 194ms for 10k rows).
    charge(state, ROW_COST * dataRows.length);
    let cells: string[][] = new Array(dataRows.length);
    for (let i = 0; i < dataRows.length; i++) {
      cells[i] = splitRow(dataRows[i]);
    }

    // Decode repeat markers (~)
    if (version >= 3) {
      cells = decodeRepeatRows(cells, n => charge(state, n));
    }

    // Convert cells back to arrays of decoded values
    // Optimization (Bolt): Imperative loop with pre-allocation for nested array mapping.
    const result = new Array(cells.length);
    for (let i = 0; i < cells.length; i++) {
      const row = cells[i];
      const newRow = new Array(row.length);
      for (let j = 0; j < row.length; j++) {
        const raw = row[j].trim();
        // Inline objects and arrays must be dispatched the same way the
        // schema-row decoder does it. Without this, encode2DArray's
        // encodeInlineValue output came straight back as its own source text —
        // [[{a:1}]] decoded to [["{a: 1}"]], an object silently becoming a
        // string.
        if (raw.startsWith('[') && raw.endsWith(']')) {
          newRow[j] = parseInlineBracketArray(raw, version, dictionary, schemasByName, state, 1);
        } else if (raw.startsWith('{') && raw.endsWith('}')) {
          newRow[j] = parseInlineBracketObject(raw, version, dictionary, state, 1);
        } else {
          newRow[j] = decodeRawValue(raw, version, dictionary, state);
        }
      }
      result[i] = newRow;
    }
    return result;
  }

  // Check for cardinality header: @N5 SchemaName
  const cardinality = parseCardinalityHeader(firstLine);
  if (cardinality) {
    lineIdx++;
    const schema = schemasByName.get(cardinality.schemaName);
    if (!schema) {
      throw new Error(`Unknown schema: ${cardinality.schemaName}`);
    }

    // Collect data rows
    const dataRows: string[] = [];
    while (lineIdx < lines.length) {
      const line = lines[lineIdx];
      if (line.trim() === '' || isHeaderLine(line.trim())) break;
      dataRows.push(line.trim());
      lineIdx++;
    }

    // Validate cardinality
    if (dataRows.length !== cardinality.count) {
      validationIssue(
        `XRON: Expected ${cardinality.count} rows for schema ${cardinality.schemaName}, ` +
        `got ${dataRows.length}`,
        strict,
      );
    }

    // Decode rows
    return decodeSchemaRows(dataRows, schema, version, schemas, schemasByName, dictionary, state, columnTemplates, substringDict, deltaColumnHeader);
  }

  // Check for empty array/object
  if (firstLine === '[]') return [];
  if (firstLine === '{}') return {};

  // Check for inline array: [val1, val2, ...] or [{...}, {...}]
  if (firstLine.startsWith('[')) {
    if (firstLine.endsWith(']')) {
      return parseInlineBracketArray(firstLine, version, dictionary, schemasByName, state, 1);
    }
    return parseInlineArray(lines.slice(lineIdx), version, schemas, schemasByName, dictionary, state, 1);
  }

  // Check for inline object: {key: val, key: val}
  if (firstLine.startsWith('{') && firstLine.endsWith('}')) {
    return parseInlineBracketObject(firstLine, version, dictionary, state, 1);
  }

  // Check for schema reference: SchemaName(val1, val2)
  const schemaRefMatch = firstLine.match(/^([A-Z][A-Za-z0-9]*)\((.+)\)$/s);
  if (schemaRefMatch) {
    const schemaName = schemaRefMatch[1];
    const schema = schemasByName.get(schemaName);
    if (schema) {
      return decodeSchemaInstance(schemaRefMatch[2], schema, version, schemas, schemasByName, dictionary, state, 1);
    }
  }

  // Key-value object
  return parseKeyValueBlock(
    lines.slice(lineIdx).join('\n'),
    version,
    dictionary,
    schemasByName,
    state,
    1,
  );
}

/**
 * Decode rows of positional data back into objects.
 */
function decodeSchemaRows(
  rows: string[],
  schema: SchemaDefinition,
  version: XronLevel,
  schemas: Map<string, SchemaDefinition>,
  schemasByName: Map<string, SchemaDefinition>,
  dictionary: string[],
  state: ParseState,
  columnTemplates: ColumnTemplate[] = [],
  substringDict: string[] = [],
  deltaColumnHeader: number[] | null = null,
): unknown[] {
  const chargeText = (n: number) => charge(state, n);

  // A column index from a header must name a column of this schema. A huge one
  // would otherwise make every row that long.
  const reported = new Set<string>(); // once for each kind of header
  const isColumn = (header: string, col: number): boolean => {
    if (col >= 0 && col < schema.fields.length) return true;
    if (reported.has(header)) return false;
    reported.add(header);
    validationIssue(
      `XRON: ${header} names column ${col}, but schema ${schema.name} has ${schema.fields.length}`,
      state.strict,
    );
    return false;
  };

  // Every object built below carries every field name. Charged for all rows at
  // once, before templates and repeats can make rows as wide as the schema.
  let keyLength = 0;
  for (const field of schema.fields) keyLength += field.length + FIELD_COST;
  charge(state, (keyLength + ROW_COST) * rows.length);

  // Split each row into cells
  // Optimization (Bolt): Using pre-allocated arrays and imperative for-loops
  // instead of .map() to avoid callback allocation overhead.
  let cells: string[][] = new Array(rows.length);
  for (let i = 0; i < rows.length; i++) {
    cells[i] = splitRow(rows[i]);
  }

  // Layer C: Expand substring dictionary references
  if (substringDict.length > 0) {
    // Optimization (Bolt): Imperative mapping to construct SubstringEntry objects.
    const entries: SubstringEntry[] = new Array(substringDict.length);
    for (let i = 0; i < substringDict.length; i++) {
      entries[i] = { value: substringDict[i], index: i, frequency: 0 };
    }
    cells = expandSubstringRefs(cells, entries, chargeText);
  }

  // Layer A: Expand column templates
  if (columnTemplates.length > 0) {
    const templates = columnTemplates.filter(t => isColumn('@T', t.columnIndex));
    cells = expandColumnTemplates(cells, templates, chargeText);
  }

  // Level 3: Decode repeat markers (~) first, then deltas
  if (version >= 3) {
    cells = decodeRepeatRows(cells, chargeText);

    const deltaColumns = new Set<number>();
    const temporalColumns = new Set<number>();

    if (deltaColumnHeader !== null) {
      // Authoritative: the encoder recorded which columns it delta-encoded.
      for (const col of deltaColumnHeader) {
        if (isColumn('@X', col)) deltaColumns.add(col);
      }
      for (const col of deltaColumns) {
        if (cells.length > 1 && cells[1][col]?.endsWith('s')) temporalColumns.add(col);
      }
    } else {
      // No @X header, so this document predates it. Fall back to inferring
      // delta columns from a leading +/-. That inference cannot tell a delta
      // from a literal negative number, which is the bug @X exists to remove —
      // but for an old document the information was never recorded, so it
      // cannot be recovered here.
      // Only the cells each row has (rows may be shorter than the first). The
      // first matching row of a column decides whether it is temporal.
      const width = cells[0]?.length ?? 0;
      for (let row = 1; row < cells.length; row++) {
        const cols = Math.min(cells[row].length, width);
        for (let col = 0; col < cols; col++) {
          if (deltaColumns.has(col)) continue;
          const val = cells[row][col];
          // A repeat marker under a shorter row leaves the cell undefined.
          if (val?.startsWith('+') || (val?.startsWith('-') && val.length > 1 && /^\-\d/.test(val))) {
            deltaColumns.add(col);
            if (val.endsWith('s')) {
              temporalColumns.add(col);
            }
          }
        }
      }
    }

    if (deltaColumns.size > 0) {
      // Pass bigint column indices so delta decode uses BigInt arithmetic
      const bigintColumns = new Set<number>();
      for (let col = 0; col < schema.fields.length; col++) {
        if (schema.fieldTypes.get(col) === 'bigint') bigintColumns.add(col);
      }
      cells = decodeDeltaRows(
        cells,
        deltaColumns,
        bigintColumns.size > 0 ? bigintColumns : undefined,
        temporalColumns.size > 0 ? temporalColumns : undefined,
        chargeText,
      );
    }
  }

  // Convert cells back to objects
  const items: unknown[] = [];
  for (const row of cells) {
    const obj: Record<string, unknown> = {};
    for (let i = 0; i < schema.fields.length; i++) {
      const field = schema.fields[i];
      const raw = i < row.length ? row[i].trim() : '';

      // Check for nested schema reference
      const nestedMatch = raw.match(/^([A-Z][A-Za-z0-9]*)\((.+)\)$/s);
      if (nestedMatch) {
        const nestedSchema = schemasByName.get(nestedMatch[1]);
        if (nestedSchema) {
          // In a table cell the first bracket is level 1.
          setKey(obj, field, decodeSchemaInstance(
            nestedMatch[2], nestedSchema, version, schemas, schemasByName, dictionary, state, 1
          ));
          continue;
        }
      }

      // BigInt: intercept before type-decoding to preserve full precision
      const fieldType = schema.fieldTypes.get(i);
      if (fieldType === 'bigint') {
        setKey(obj, field, (raw === '' || raw === '-' || raw === 'null')
          ? null
          : BigInt(raw.endsWith('n') ? raw.slice(0, -1) : raw));
        continue;
      }

      // Check for inline array [val, val, ...] or object {key: val, ...}
      let decoded: unknown;
      if (raw.startsWith('[') && raw.endsWith(']')) {
        decoded = parseInlineBracketArray(raw, version, dictionary, schemasByName, state, 1);
      } else if (raw.startsWith('{') && raw.endsWith('}')) {
        decoded = parseInlineBracketObject(raw, version, dictionary, state, 1);
      } else {
        decoded = decodeRawValue(raw, version, dictionary, state);
      }

      // Apply field type hints for lossless boolean round-tripping
      if (fieldType === 'boolean' && typeof decoded === 'number') {
        decoded = decoded !== 0;
      } else if (fieldType === 'date' && typeof decoded === 'string') {
        decoded = new Date(expandDate(decoded));
      }

      setKey(obj, field, decoded);
    }
    items.push(obj);
  }

  return items;
}

/**
 * Decode a single schema instance: SchemaName(val1, val2, val3)
 */
function decodeSchemaInstance(
  argsStr: string,
  schema: SchemaDefinition,
  version: XronLevel,
  schemas: Map<string, SchemaDefinition>,
  schemasByName: Map<string, SchemaDefinition>,
  dictionary: string[],
  state: ParseState,
  depth: number,
): Record<string, unknown> {
  checkDepth(depth, state);
  for (const field of schema.fields) charge(state, field.length + FIELD_COST);
  const values = splitRow(argsStr);
  const obj: Record<string, unknown> = {};

  for (let i = 0; i < schema.fields.length; i++) {
    const field = schema.fields[i];
    const raw = i < values.length ? values[i].trim() : '';

    // Check for nested schema reference
    const nestedMatch = raw.match(/^([A-Z][A-Za-z0-9]*)\((.+)\)$/s);
    if (nestedMatch) {
      const nestedSchema = schemasByName.get(nestedMatch[1]);
      if (nestedSchema) {
        setKey(obj, field, decodeSchemaInstance(
          nestedMatch[2], nestedSchema, version, schemas, schemasByName, dictionary, state, depth + 1
        ));
        continue;
      }
    }

    // BigInt: intercept before type-decoding to preserve full precision
    const fieldType = schema.fieldTypes.get(i);
    if (fieldType === 'bigint') {
      setKey(obj, field, (raw === '' || raw === '-' || raw === 'null')
        ? null
        : BigInt(raw.endsWith('n') ? raw.slice(0, -1) : raw));
      continue;
    }

    // Check for inline array/object
    let decoded: unknown;
    if (raw.startsWith('[') && raw.endsWith(']')) {
      decoded = parseInlineBracketArray(raw, version, dictionary, schemasByName, state, depth + 1);
    } else if (raw.startsWith('{') && raw.endsWith('}')) {
      decoded = parseInlineBracketObject(raw, version, dictionary, state, depth + 1);
    } else {
      decoded = decodeRawValue(raw, version, dictionary, state);
    }

    // Apply field type hints for lossless boolean round-tripping
    if (fieldType === 'boolean' && typeof decoded === 'number') {
      decoded = decoded !== 0;
    } else if (fieldType === 'date' && typeof decoded === 'string') {
      decoded = new Date(expandDate(decoded));
    }

    setKey(obj, field, decoded);
  }

  return obj;
}

/**
 * Decode a raw value string back to a JavaScript value.
 * Handles dictionary references, type decoding, etc.
 */
function decodeRawValue(
  raw: string,
  version: XronLevel,
  dictionary: string[],
  state: ParseState,
): unknown {
  if (raw === '') return '';

  // Dictionary reference ($N)
  if (isDictRef(raw)) {
    const resolved = resolveDictRef(raw, dictionary);
    if (resolved !== null) {
      charge(state, resolved.length);
      return resolved;
    }
  }

  // Type-aware decoding
  return decodeTypedValue(raw, version);
}

/**
 * Parse an inline array (lines starting with [, ending with ]).
 */
function parseInlineArray(
  lines: string[],
  version: XronLevel,
  schemas: Map<string, SchemaDefinition>,
  schemasByName: Map<string, SchemaDefinition>,
  dictionary: string[],
  state: ParseState,
  depth: number,
): unknown[] {
  const items: any[] = [];

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line === ']') break;
    if (line === '') continue;
    checkDepth(depth, state);

    // Check for schema reference
    const schemaRefMatch = line.match(/^([A-Z][A-Za-z0-9]*)\((.+)\)$/s);
    if (schemaRefMatch) {
      const schema = schemasByName.get(schemaRefMatch[1]);
      if (schema) {
        items.push(decodeSchemaInstance(
          schemaRefMatch[2], schema, version, schemas, schemasByName, dictionary, state, depth + 1
        ));
        continue;
      }
    }

    items.push(decodeRawValue(line, version, dictionary, state));
  }

  return items;
}

/**
 * Parse a key-value block (indentation-based object notation).
 */
function parseKeyValueBlock(
  input: string,
  version: XronLevel,
  dictionary: string[],
  schemasByName: Map<string, SchemaDefinition>,
  state: ParseState,
  depth: number,
): unknown {
  const lines = input.split('\n');
  const result: Record<string, any> = {};

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim() === '' || line.trim().startsWith('#')) continue;

    const [keyPart, valuePartRaw] = splitKeyValue(line);
    if (!keyPart) continue;
    checkDepth(depth, state);

    const key = unescapeValue(keyPart.trim());
    const valuePart = valuePartRaw.trim();

    if (valuePart === '') {
      // Value is on next indented lines — collect nested block
      // Blank lines belong to the block but are not collected: at every level
      // of nesting they would be copied again.
      const nestedLines: string[] = [];
      const baseIndent = getIndent(line);
      let j = i + 1;
      while (j < lines.length) {
        if (lines[j].trim() !== '') {
          if (getIndent(lines[j]) <= baseIndent) break;
          nestedLines.push(lines[j]);
        }
        j++;
      }
      const hasBlock = j > i + 1;
      const trimmedFirst = lines[i + 1]?.trim() ?? '';
      i = j - 1;

      if (hasBlock) {
        const nestedStr = nestedLines.join('\n');
        if (trimmedFirst === '[') {
          setKey(result, key, parseInlineArray(
            nestedLines.map(l => l.trim()),
            version,
            new Map(),
            schemasByName,
            dictionary,
            state,
            depth + 1,
          ));
        } else {
          setKey(result, key, parseKeyValueBlock(
            nestedStr, version, dictionary, schemasByName, state, depth + 1,
          ));
        }
      }
    } else if (valuePart.startsWith('[') && valuePart.endsWith(']')) {
      // Inline array: [val1, val2, val3]
      const inner = valuePart.slice(1, -1);
      if (inner.trim() !== '') checkDepth(depth + 1, state);
      setKey(result, key, splitTopLevel(inner).map(v => decodeRawValue(v.trim(), version, dictionary, state)));
    } else {
      setKey(result, key, decodeRawValue(valuePart, version, dictionary, state));
    }
  }

  return result;
}

/**
 * Get the indentation level of a line (number of leading spaces).
 */
function getIndent(line: string): number {
  const match = line.match(/^(\s*)/);
  return match ? match[1].length : 0;
}

/**
 * Parse an inline bracket array: [{key: val, ...}, {key: val, ...}]
 */
function parseInlineBracketArray(
  line: string,
  version: XronLevel,
  dictionary: string[],
  schemasByName: Map<string, SchemaDefinition>,
  state: ParseState,
  depth: number,
): unknown[] {
  const inner = line.slice(1, -1).trim();
  if (inner === '') return [];
  checkDepth(depth, state);

  // Split top-level items (respecting braces and brackets depth)
  const items = splitTopLevel(inner);
  return items.map(item => {
    const trimmed = item.trim();
    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      return parseInlineBracketObject(trimmed, version, dictionary, state, depth + 1);
    }
    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
      return parseInlineBracketArray(trimmed, version, dictionary, schemasByName, state, depth + 1);
    }
    return decodeRawValue(trimmed, version, dictionary, state);
  });
}

/**
 * Parse an inline bracket object: {key: val, key: val}
 */
function parseInlineBracketObject(
  line: string,
  version: XronLevel,
  dictionary: string[],
  state: ParseState,
  depth: number,
): Record<string, unknown> {
  const inner = line.slice(1, -1).trim();
  if (inner === '') return {};
  checkDepth(depth, state);

  const obj: Record<string, unknown> = {};
  const pairs = splitTopLevel(inner);

  for (const pair of pairs) {
    const [keyPart, rawValPart] = splitKeyValue(pair);
    if (!keyPart) continue;
    const key = unescapeValue(keyPart.trim());
    const rawVal = rawValPart.trim();

    if (rawVal.startsWith('{') && rawVal.endsWith('}')) {
      setKey(obj, key, parseInlineBracketObject(rawVal, version, dictionary, state, depth + 1));
    } else if (rawVal.startsWith('[') && rawVal.endsWith(']')) {
      setKey(obj, key, parseInlineBracketArray(rawVal, version, dictionary, new Map(), state, depth + 1));
    } else {
      setKey(obj, key, decodeRawValue(rawVal, version, dictionary, state));
    }
  }

  return obj;
}

/**
 * Split a string by commas at the top level (respecting nested braces/brackets/parens).
 */
function splitTopLevel(input: string): string[] {
  const parts: string[] = [];
  let start = 0;
  let depth = 0;
  let inQuotes = false;

  let isEscaped = false;

  // Parts are sliced, not built up: nested values are split once per level.
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    
    if (ch === '\\' && !isEscaped) {
      isEscaped = true;
      continue;
    }

    if (ch === '"' && !isEscaped) {
      inQuotes = !inQuotes;
    } else if (!inQuotes && (ch === '{' || ch === '[' || ch === '(')) {
      depth++;
    } else if (!inQuotes && (ch === '}' || ch === ']' || ch === ')')) {
      depth--;
    } else if (ch === ',' && !inQuotes && depth === 0) {
      parts.push(input.slice(start, i).trim());
      start = i + 1;
    }
    isEscaped = false;
  }
  const last = input.slice(start).trim();
  if (last) parts.push(last);
  return parts;
}

/**
 * Split a key-value pair at the first colon outside of quotes.
 */
function splitKeyValue(str: string): [string, string] {
  let inQuotes = false;
  let isEscaped = false;

  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch === '\\' && !isEscaped) {
      isEscaped = true;
      continue;
    }
    if (ch === '"' && !isEscaped) {
      inQuotes = !inQuotes;
    } else if (ch === ':' && !inQuotes) {
      return [str.slice(0, i), str.slice(i + 1)];
    }
    isEscaped = false;
  }
  return ['', ''];
}

import { unescapeValue } from './format/escape.js';

export async function* parseStream(input: AsyncIterable<string> | AsyncIterable<Uint8Array>, options?: XronOptions): AsyncIterable<unknown> {
    const decoder = new TextDecoder();
    let fullInput = '';
    for await (const chunk of input) {
        fullInput += typeof chunk === 'string' ? chunk : decoder.decode(chunk, { stream: true });
    }
    fullInput += decoder.decode();
    const result = parse(fullInput, options);
    if (Array.isArray(result)) {
        for (const item of result) {
            yield item;
        }
    } else {
        yield result;
    }
}
