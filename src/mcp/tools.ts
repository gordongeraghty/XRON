import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { XRON, XronLevelOrAuto } from '../index.js';
import { parseWithLimit } from '../parse.js';
import { parseChecksumHeader } from '../format/header.js';
import { holdsInexactNumber, INEXACT_NUMBER_MESSAGE } from '../utils/json-numbers.js';

export const SERVER_NAME = 'xron-format';
export const SERVER_VERSION = (() => {
  try {
    const dir = path.dirname(fileURLToPath(import.meta.url));
    const oneUp = path.resolve(dir, '../package.json');
    const twoUp = path.resolve(dir, '../../package.json');
    const pkgPath = fs.existsSync(oneUp) ? oneUp : twoUp;
    return (JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { version?: string }).version ?? '0.7.2';
  } catch {
    return '0.7.2';
  }
})();

export const FORMAT_HINT =
  '[XRON lossless table: @S=schema, @D=dict ($ref), @T=col template, @P=substr (%N;), @X=delta cols (+N/+Ns), ~=repeat]';

export const HOST_LIMITS = {
  vscode_copilot_bytes: 7800,
  antigravity_and_codex_bytes: 8800,
  /** Dual-tier target: safe ceiling across bare hosts (Codex 10,000 B, Antigravity 10,240 B). */
  bare_hosts_safe_bytes: 9500,
  /** Dual-tier target: safe ceiling under mksglu/context-mode REPLACE_TRIGGER_BYTES = 4096. */
  context_mode_safe_bytes: 4000,
  /** VS Code Copilot v1.146.0+ largeOutput.maxSizeBytes (microsoft/vscode#345700). */
  vscode_copilot_v1146_bytes: 20480,
};

export const MAX_INPUT_BYTES = 10 * 1024 * 1024;

/** Characters of decoded text `xron_decompress` allows a document to multiply into. */
const MAX_DECODED_LENGTH = 100_000_000;

/** Per-tool Claude Code inline cap (chars) advertised via `_meta["anthropic/maxResultSizeChars"]`. */
export const CLAUDE_MAX_RESULT_SIZE_CHARS = 200000;

/**
 * True when any line exceeds `maxLineChars` (default 1,900). VS Code `read_file` silently
 * cuts lines longer than 2,000 chars with no column paging (microsoft/vscode#352243).
 */
export function hasLongLineOverLimit(text: string, maxLineChars = 1900): boolean {
  if (!Number.isFinite(maxLineChars) || maxLineChars < 0) {
    throw new RangeError('maxLineChars must be a finite non-negative number');
  }
  if (typeof text !== 'string') return false;
  for (const line of text.split(/\r\n|\r|\n/)) {
    if (line.length > maxLineChars) return true;
  }
  return false;
}

const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

export const STANDALONE_TOOLS = [
  {
    name: 'xron_compress',
    title: 'Compress JSON to Lossless XRON',
    description:
      'Compresses a JSON string or workspace JSON file into lossless XRON format (reducing LLM context tokens by up to 80% with CRC32 @C integrity verification). At level "auto", returns raw JSON if the payload is smaller than min_compress_size or no level has a lower estimated token count.',
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        json_text: {
          type: 'string',
          description: 'Raw JSON string to compress losslessly into XRON.',
        },
        file_path: {
          type: 'string',
          description:
            'Optional workspace-relative path to a .json file (reads locally without bloating prompt context).',
        },
        level: {
          type: 'string',
          enum: ['auto', '1', '2', '3'],
          default: 'auto',
          description:
            "Compression level ('auto' picks the level, or raw JSON, with the lowest estimated token count).",
        },
        min_compress_size: {
          type: 'integer',
          minimum: 0,
          maximum: 1048576,
          default: 150,
          description: 'Minimum UTF-8 JSON byte length before compression runs in auto mode.',
        },
      },
    },
  },
  {
    name: 'xron_decompress',
    title: 'Decompress & Verify XRON to JSON',
    _meta: { 'anthropic/maxResultSizeChars': CLAUDE_MAX_RESULT_SIZE_CHARS },
    description:
      'Parses an XRON payload back into canonical JSON while enforcing strict CRC32 (@C) checksum and row-cardinality (@N) integrity checks.',
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['xron_text'],
      properties: {
        xron_text: {
          type: 'string',
          description: 'XRON-encoded document (optionally prefixed with the [XRON ...] hint line).',
        },
        pretty: {
          type: 'boolean',
          default: false,
          description: 'Format returned JSON with 2-space indentation when true.',
        },
      },
    },
  },
  {
    name: 'xron_analyze',
    title: 'Analyse JSON Token Savings & MCP Host Spill Thresholds',
    description:
      'Analyses a JSON string or workspace JSON file across XRON Levels 1, 2, and 3, reporting token reduction, active compression layers, and whether XRON keeps the response underneath VS Code Copilot (8 KiB) and Antigravity/Codex (10 KiB) inline tool-output limits.',
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        json_text: {
          type: 'string',
          description: 'Raw JSON string to inspect.',
        },
        file_path: {
          type: 'string',
          description: 'Optional workspace-relative path to a .json file to inspect.',
        },
      },
    },
  },
];

function isSensitiveFileName(filePath: string): boolean {
  const base = path.basename(filePath).toLowerCase();
  return (
    base === '.env' ||
    base.startsWith('.env.') ||
    base === '.npmrc' ||
    base.endsWith('.pem') ||
    base.endsWith('.key') ||
    base.startsWith('id_rsa') ||
    base.startsWith('id_ed25519')
  );
}

/**
 * Resolve a user-supplied file_path strictly within the current workspace (process.cwd()),
 * rejecting parent directory traversal, symlink escapes, and sensitive filenames.
 */
export function resolveWorkspaceSafePath(filePath: string): string {
  if (!filePath || typeof filePath !== 'string') {
    throw new Error('file_path must be a non-empty string');
  }
  const rootReal = fs.realpathSync(process.cwd());
  const candidate = path.resolve(rootReal, filePath);
  const rel = path.relative(rootReal, candidate);
  if (rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel)) {
    throw new Error('Access denied: file_path escapes the current workspace');
  }
  if (isSensitiveFileName(candidate)) {
    throw new Error(`Access denied: reading sensitive file '${path.basename(candidate)}' is blocked`);
  }
  if (!fs.existsSync(candidate)) {
    throw new Error(`File not found: ${filePath}`);
  }
  // The native call returns the name on disk. Windows opens one file under many
  // spellings (".env::$DATA", "ENV~1", ".env/"), so the checks run on that name.
  const targetReal = fs.realpathSync.native(candidate);
  const targetRel = path.relative(fs.realpathSync.native(rootReal), targetReal);
  if (targetRel === '..' || targetRel.startsWith('..' + path.sep) || path.isAbsolute(targetRel)) {
    throw new Error('Access denied: symlink resolves outside the current workspace');
  }
  // "file.json:name" reads a hidden second content of the file.
  if (process.platform === 'win32' && targetRel.includes(':')) {
    throw new Error('Access denied: file_path names a stream (a named stream of a file is blocked)');
  }
  if (isSensitiveFileName(targetReal)) {
    throw new Error(`Access denied: reading sensitive file '${path.basename(targetReal)}' is blocked`);
  }
  return targetReal;
}

function readJsonInput(args: Record<string, unknown>): { raw: string; parsed: unknown } {
  const jsonText = args.json_text;
  const filePath = args.file_path;
  let raw: string;
  if (typeof jsonText === 'string' && jsonText.length > 0) {
    if (Buffer.byteLength(jsonText, 'utf8') > MAX_INPUT_BYTES) {
      throw new Error(`Input exceeds ${MAX_INPUT_BYTES} byte limit`);
    }
    raw = jsonText;
  } else if (typeof filePath === 'string' && filePath.length > 0) {
    const safePath = resolveWorkspaceSafePath(filePath);
    const stat = fs.lstatSync(safePath);
    if (!stat.isFile()) {
      throw new Error('file_path must refer to a regular file');
    }
    if (stat.size > MAX_INPUT_BYTES) {
      throw new Error(`Input file exceeds ${MAX_INPUT_BYTES} byte limit`);
    }
    raw = fs.readFileSync(safePath, 'utf8');
  } else {
    throw new Error('Provide either json_text or file_path');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    // The parser's message quotes the text, which must not leave a file this way.
    if (raw !== jsonText) throw new Error('file_path is not valid JSON');
    throw err;
  }
  return { raw, parsed };
}

interface SchemaProperty {
  type: string;
  enum?: readonly string[];
  minimum?: number;
  maximum?: number;
}

interface ToolInputSchema {
  additionalProperties?: boolean;
  required?: readonly string[];
  properties: Record<string, SchemaProperty | undefined>;
}

function validateToolArgs(
  toolName: string,
  schema: ToolInputSchema,
  args: Record<string, unknown>,
): void {
  if (!args || typeof args !== 'object' || Array.isArray(args)) {
    throw new Error(`Invalid arguments for ${toolName}: expected an object`);
  }
  if (schema.additionalProperties === false) {
    for (const key of Object.keys(args)) {
      if (!Object.prototype.hasOwnProperty.call(schema.properties, key) || !schema.properties[key]) {
        throw new Error(`Invalid arguments for ${toolName}: unknown property '${key}'`);
      }
    }
  }
  for (const reqKey of schema.required ?? []) {
    if (!Object.prototype.hasOwnProperty.call(args, reqKey) || args[reqKey] === undefined) {
      throw new Error(`Invalid arguments for ${toolName}: missing required property '${reqKey}'`);
    }
  }
  for (const [key, value] of Object.entries(args)) {
    if (value === undefined) continue;
    const prop = schema.properties[key];
    if (!prop) continue;
    if (prop.type === 'string') {
      if (typeof value !== 'string') {
        throw new Error(`Invalid arguments for ${toolName}: '${key}' must be a string`);
      }
      if (prop.enum && !prop.enum.includes(value)) {
        throw new Error(
          `Invalid arguments for ${toolName}: '${key}' must be one of ${prop.enum.join(', ')}`,
        );
      }
    } else if (prop.type === 'boolean') {
      if (typeof value !== 'boolean') {
        throw new Error(`Invalid arguments for ${toolName}: '${key}' must be a boolean`);
      }
    } else if (prop.type === 'integer') {
      if (typeof value !== 'number' || !Number.isInteger(value)) {
        throw new Error(`Invalid arguments for ${toolName}: '${key}' must be an integer`);
      }
      if (prop.minimum !== undefined && value < prop.minimum) {
        throw new Error(
          `Invalid arguments for ${toolName}: '${key}' must be >= ${prop.minimum}`,
        );
      }
      if (prop.maximum !== undefined && value > prop.maximum) {
        throw new Error(
          `Invalid arguments for ${toolName}: '${key}' must be <= ${prop.maximum}`,
        );
      }
    }
  }
}

export interface ContentItem {
  type: string;
  text?: string;
  [k: string]: unknown;
}

export function compressToolContentItems(
  items: ContentItem[],
  minCompressSize = 150,
  isError = false,
): ContentItem[] {
  if (isError || !Array.isArray(items)) return items;
  return items.map((item) => {
    if (item.type !== 'text' || typeof item.text !== 'string') return item;
    if (Buffer.byteLength(item.text, 'utf8') > MAX_INPUT_BYTES) return item;
    const trimmed = item.text.trim();
    if (
      Buffer.byteLength(trimmed, 'utf8') < minCompressSize ||
      (!trimmed.startsWith('{') && !trimmed.startsWith('['))
    ) {
      return item;
    }
    try {
      const parsed = JSON.parse(trimmed);
      if (holdsInexactNumber(trimmed)) return item;
      const compressed = XRON.stringify(parsed, { level: 'auto', minCompressSize });
      // Never prepend FORMAT_HINT if auto fell back to raw JSON or if hint wipes out byte savings
      if (!compressed.startsWith('@v')) return item;
      const framed = `${FORMAT_HINT}\n${compressed}`;
      if (Buffer.byteLength(framed, 'utf8') >= Buffer.byteLength(trimmed, 'utf8')) {
        return item;
      }
      return { ...item, type: 'text', text: framed };
    } catch {
      return item;
    }
  });
}

/**
 * Drop one trailing "<!-- xron_meta: ... -->" comment. Not a regex: one that
 * ends in `$` takes quadratic time over many repeated openings.
 */
function stripMetaComment(text: string): string {
  const at = text.lastIndexOf('\n\n<!-- xron_meta: ');
  return at !== -1 && text.slice(at).trimEnd().endsWith(' -->') ? text.slice(0, at) : text;
}

/**
 * `xron_decompress` promises to verify, so an XRON document must carry its
 * checksum. The library accepts one without it (FORMAT_SPEC 2.7). Raw JSON and
 * bare values have none to carry.
 */
function assertVerifiable(text: string): void {
  const trimmed = text.trimStart();
  if (!trimmed.startsWith('@')) return;
  const [version, checksum = ''] = trimmed.split('\n', 2);
  if (!version.startsWith('@v')) {
    throw new Error('XRON document must start with its @v version line');
  }
  if (parseChecksumHeader(checksum.trim()) === null) {
    throw new Error('XRON document has no @C checksum on its second line, so it cannot be verified');
  }
}

export async function handleStandaloneToolCall(
  name: string,
  args: Record<string, unknown> = {},
): Promise<{ content: ContentItem[]; isError?: boolean }> {
  try {
    const tool = STANDALONE_TOOLS.find((t) => t.name === name);
    if (!tool) {
      return {
        isError: true,
        content: [{ type: 'text', text: `Unknown tool: ${name}` }],
      };
    }
    validateToolArgs(name, tool.inputSchema as ToolInputSchema, args);

    if (name === 'xron_compress') {
      const { raw, parsed } = readJsonInput(args);
      const rawLevel = typeof args.level === 'string' ? args.level : 'auto';
      const level: XronLevelOrAuto =
        rawLevel === '1' ? 1 : rawLevel === '2' ? 2 : rawLevel === '3' ? 3 : 'auto';
      const minCompressSize =
        typeof args.min_compress_size === 'number' ? args.min_compress_size : 150;

      if (holdsInexactNumber(raw)) {
        if (level !== 'auto') throw new Error(INEXACT_NUMBER_MESSAGE);
        return { content: [{ type: 'text', text: raw }] };
      }
      const compressed = XRON.stringify(parsed, { level, minCompressSize });
      const origBytes = Buffer.byteLength(raw, 'utf8');
      const outBytes = Buffer.byteLength(compressed, 'utf8');
      const meta = {
        original_bytes: origBytes,
        compressed_bytes: outBytes,
        byte_reduction_pct: origBytes > 0 ? Number(((1 - outBytes / origBytes) * 100).toFixed(1)) : 0,
        used_xron: compressed.startsWith('@v'),
      };
      return {
        content: compressed.startsWith('@v')
          ? [
              { type: 'text', text: compressed },
              { type: 'text', text: JSON.stringify(meta) },
            ]
          : [{ type: 'text', text: compressed }],
      };
    }

    if (name === 'xron_decompress') {
      const xronText = args.xron_text;
      if (typeof xronText !== 'string' || !xronText.trim()) {
        throw new Error('xron_text must be a non-empty string');
      }
      if (Buffer.byteLength(xronText, 'utf8') > MAX_INPUT_BYTES) {
        throw new Error(`Input exceeds ${MAX_INPUT_BYTES} byte limit`);
      }
      let stripped = xronText;
      if (xronText.startsWith('[XRON')) {
        const nlIdx = xronText.indexOf('\n');
        stripped = nlIdx === -1 ? '' : xronText.slice(nlIdx + 1);
      }
      stripped = stripMetaComment(stripped);
      if (!stripped.trim()) throw new Error('xron_text holds no document');
      assertVerifiable(stripped);
      const parsed = parseWithLimit(stripped, { strictValidation: true }, MAX_DECODED_LENGTH);
      const pretty = args.pretty === true;
      const text = JSON.stringify(parsed, null, pretty ? 2 : undefined);
      // Escapes and indentation can make the text far longer than what was decoded.
      if (text.length > MAX_DECODED_LENGTH) {
        throw new RangeError('Maximum decoded length exceeded');
      }
      return { content: [{ type: 'text', text }] };
    }

    if (name === 'xron_analyze') {
      const { raw, parsed } = readJsonInput(args);
      const stats = await XRON.analyze(parsed, { level: 'auto' });
      const rec = XRON.recommend(parsed, { level: 'auto' });
      const autoOut = XRON.stringify(parsed, { level: 'auto' });
      const jsonBytes = Buffer.byteLength(raw, 'utf8');
      const xronBytes = Buffer.byteLength(autoOut, 'utf8');
      const report = {
        json_bytes: jsonBytes,
        xron_bytes: xronBytes,
        byte_reduction_pct:
          jsonBytes > 0 ? Number(((1 - xronBytes / jsonBytes) * 100).toFixed(1)) : 0,
        ...stats,
        recommended_level: rec.recommendedLevel,
        will_compress: rec.willCompress,
        inline_host_fit: {
          vscode_copilot_limit_bytes: HOST_LIMITS.vscode_copilot_bytes,
          fits_vscode_copilot: xronBytes <= HOST_LIMITS.vscode_copilot_bytes,
          antigravity_and_codex_limit_bytes: HOST_LIMITS.antigravity_and_codex_bytes,
          fits_antigravity_and_codex: xronBytes <= HOST_LIMITS.antigravity_and_codex_bytes,
        },
      };
      return {
        content: [{ type: 'text', text: JSON.stringify(report, null, 2) }],
      };
    }

    return {
      isError: true,
      content: [{ type: 'text', text: `Unknown tool: ${name}` }],
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      isError: true,
      content: [{ type: 'text', text: `Error: ${message}` }],
    };
  }
}
