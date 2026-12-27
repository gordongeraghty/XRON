import { randomBytes } from 'node:crypto';
import {
  constants,
  copyFileSync,
  existsSync,
  lstatSync,
  readFileSync,
  realpathSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { XRON, XronLevelOrAuto } from '../index.js';
import { holdsInexactNumber, INEXACT_NUMBER_MESSAGE } from '../utils/json-numbers.js';

function getCliVersion(): string {
  try {
    const dir = path.dirname(fileURLToPath(import.meta.url));
    const oneUp = path.resolve(dir, '../package.json');
    const twoUp = path.resolve(dir, '../../package.json');
    const pkgPath = existsSync(oneUp) ? oneUp : twoUp;
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as { version?: string };
    return pkg.version ?? '0.7.2';
  } catch {
    return '0.7.2';
  }
}

const CLI_VERSION = getCliVersion();

const USAGE = `xron-cli v${CLI_VERSION} - XRON compression for files and pipes

Usage:
  xron compress   [file.json]  [-o <output>] [--level <1|2|3|auto>] [--min-size <bytes>]
  xron decompress [file.xron]  [-o <output>]   Decompress XRON to JSON
  xron analyze    [file.json]  [--exact-tokens] Show compression metrics
  xron --version                                Show version
  xron --help                                   Show this help

When no file is given, reads from stdin. Pipe-friendly:
  echo '{"a":1}' | xron compress
  curl api/data | xron compress -o out.xron
  cat data.xron | xron decompress

Options:
  -o, --output <file>     Write to file instead of stdout
  --level <1|2|3|auto>    Compression level (default: auto)
  --min-size <bytes>      Minimum JSON bytes before compressing in auto mode (default: 0)
  --exact-tokens          Require exact BPE token counting (gpt-tokenizer or tiktoken)
  -v, --version           Show version
  -h, --help              Show help`;

function die(msg: string): never {
  console.error(`Error: ${msg}`);
  process.exit(1);
}

function parseLevel(raw: string): XronLevelOrAuto {
  if (raw === 'auto') return 'auto';
  if (raw === '1') return 1;
  if (raw === '2') return 2;
  if (raw === '3') return 3;
  die(`Invalid --level '${raw}'. Expected 1, 2, 3, or auto.`);
}

function parseMinSize(raw: string): number {
  if (raw.trim() === '') {
    die(`Invalid --min-size '${raw}'. Expected a non-negative integer.`);
  }
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0) {
    die(`Invalid --min-size '${raw}'. Expected a non-negative integer.`);
  }
  return n;
}

function requireFlagValue(args: string[], index: number, flag: string): string {
  if (index + 1 >= args.length) {
    die(`Missing value for '${flag}'.`);
  }
  return args[index + 1];
}

function parseArgs(argv: string[]) {
  const args = argv.slice(2);
  const command = args[0];
  let file: string | undefined;
  let output: string | undefined;
  let exactTokens = false;
  let level: XronLevelOrAuto = 'auto';
  let minSize = 0;

  for (let i = 1; i < args.length; i++) {
    const arg = args[i];
    if (arg === '-o' || arg === '--output') {
      output = requireFlagValue(args, i, arg);
      i++;
      if (!output) {
        die(`Missing value for '${arg}'.`);
      }
    } else if (arg === '--exact-tokens') {
      exactTokens = true;
    } else if (arg === '--level') {
      level = parseLevel(requireFlagValue(args, i, arg));
      i++;
    } else if (arg === '--min-size') {
      minSize = parseMinSize(requireFlagValue(args, i, arg));
      i++;
    } else if (arg === '-' || !arg.startsWith('-')) {
      file = arg;
    } else {
      die(`Unknown flag '${arg}'. Run 'xron --help' for usage.`);
    }
  }

  return { command, file, output, exactTokens, level, minSize };
}

/**
 * Read input from a file argument or stdin.
 * When no file is provided and stdin is piped, reads all of stdin.
 */
async function readInput(file: string | undefined): Promise<string> {
  if (file && file !== '-') {
    return readFileSync(file, 'utf-8');
  }

  // Read from stdin
  if (process.stdin.isTTY) {
    die("No file argument and no data piped to stdin. Run 'xron --help' for usage.");
  }

  return new Promise<string>((resolve, reject) => {
    const chunks: Buffer[] = [];
    process.stdin.on('data', (chunk: Buffer) => chunks.push(chunk));
    process.stdin.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
    process.stdin.on('error', reject);
  });
}

function safeUnlink(filePath: string): void {
  try {
    unlinkSync(filePath);
  } catch {
    // Ignore cleanup errors (e.g. ENOENT)
  }
}

export function writeFileAtomicWithBackup(
  targetPath: string,
  text: string,
  fsOps?: { renameSync?: typeof renameSync },
): void {
  const resolvedTarget = path.resolve(targetPath);
  const bakPath = `${resolvedTarget}.bak`;
  const dir = path.dirname(resolvedTarget);
  const base = path.basename(resolvedTarget);
  const nonce = randomBytes(6).toString('hex');
  const tmpPath = path.join(dir, `.${base}.${process.pid}.${nonce}.tmp`);
  const bakTmpPath = path.join(dir, `.${base}.${process.pid}.${nonce}.bak.tmp`);

  let targetExists = false;
  try {
    const targetStat = lstatSync(resolvedTarget);
    if (targetStat.isSymbolicLink()) {
      throw new Error(`Refusing to write to symlink '${targetPath}'.`);
    }
    if (!targetStat.isFile()) {
      throw new Error(`Refusing to overwrite non-regular file '${targetPath}'.`);
    }
    targetExists = true;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
  }

  try {
    const bakStat = lstatSync(bakPath);
    if (bakStat.isSymbolicLink()) {
      throw new Error(`Refusing to use symlink backup '${targetPath}.bak'.`);
    }
    if (!bakStat.isFile()) {
      throw new Error(`Refusing to use non-regular backup '${targetPath}.bak'.`);
    }
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
  }

  const doRenameSync = fsOps?.renameSync ?? renameSync;
  let stage: 'tmp' | 'bakTmp' | 'renameTarget' | 'renameBak' = 'tmp';
  let renamedTarget = false;
  let bakMoved = false;
  let rollbackFailed = false;
  try {
    writeFileSync(tmpPath, text, { encoding: 'utf-8', flag: 'wx' });
    if (targetExists) {
      stage = 'bakTmp';
      copyFileSync(resolvedTarget, bakTmpPath, constants.COPYFILE_EXCL);
    }
    stage = 'renameTarget';
    doRenameSync(tmpPath, resolvedTarget);
    renamedTarget = true;
    if (targetExists) {
      stage = 'renameBak';
      doRenameSync(bakTmpPath, bakPath);
      bakMoved = true;
    }
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    let rollbackErr: unknown;
    if (renamedTarget && targetExists && !bakMoved) {
      try {
        doRenameSync(bakTmpPath, resolvedTarget);
        bakMoved = true;
      } catch (rbErr) {
        // Keep bakTmpPath on disk when rollback fails so prior target bytes are never deleted.
        rollbackFailed = true;
        rollbackErr = rbErr;
      }
    }
    if (
      targetExists &&
      !bakMoved &&
      !rollbackFailed &&
      (stage === 'renameTarget' || stage === 'renameBak' || (stage === 'bakTmp' && code !== 'EEXIST'))
    ) {
      safeUnlink(bakTmpPath);
    }
    if (!renamedTarget && !(stage === 'tmp' && code === 'EEXIST')) {
      safeUnlink(tmpPath);
    }
    if (rollbackFailed) {
      const origMsg = err instanceof Error ? err.message : String(err);
      const rbMsg = rollbackErr instanceof Error ? rollbackErr.message : String(rollbackErr);
      const wrapped = new Error(
        `Backup failed (${origMsg}) and rollback failed (${rbMsg}); original target preserved at '${bakTmpPath}'.`,
      ) as NodeJS.ErrnoException;
      if (code) wrapped.code = code;
      throw wrapped;
    }
    throw err;
  }
}

function emit(text: string, output: string | undefined) {
  if (!output) {
    process.stdout.write(text);
    return;
  }

  writeFileAtomicWithBackup(output, text);
  console.error(`Written to ${output}`);
}

async function compress(
  file: string | undefined,
  output: string | undefined,
  level: XronLevelOrAuto,
  minSize: number,
) {
  const raw = await readInput(file);
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    die(`Failed to parse JSON from ${file ?? 'stdin'}`);
  }
  if (holdsInexactNumber(raw)) {
    if (level !== 'auto') die(INEXACT_NUMBER_MESSAGE);
    emit(raw, output);
    return;
  }
  const compressed = XRON.stringify(data, { level, minCompressSize: minSize });
  emit(compressed, output);
}

async function decompress(file: string | undefined, output: string | undefined) {
  const raw = await readInput(file);
  const data = XRON.parse(raw);
  const json = JSON.stringify(data, null, 2);
  emit(json, output);
}

async function analyzeFile(file: string | undefined, exactTokens = false) {
  const raw = await readInput(file);
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    die(`Failed to parse JSON from ${file ?? 'stdin'}`);
  }

  const stats = await XRON.analyze(data, { level: 'auto' });
  const jsonSize = Buffer.byteLength(raw, 'utf-8');
  const xronSize = Buffer.byteLength(XRON.stringify(data, { level: 'auto' }), 'utf-8');
  const tokenMode = stats.tokenMode ?? 'estimated';

  if (exactTokens && tokenMode !== 'exact') {
    console.error(
      'Warning: Neither gpt-tokenizer nor tiktoken is installed. Reporting estimated BPE counts.',
    );
    console.error('Install gpt-tokenizer or tiktoken for exact counts: npm install gpt-tokenizer');
  }

  const label = file && file !== '-' ? file : 'stdin';
  console.log(`File:            ${label}`);
  console.log(`JSON size:       ${jsonSize} bytes`);
  console.log(`XRON size:       ${xronSize} bytes`);
  console.log(`Byte reduction:  ${jsonSize > 0 ? Math.round((1 - xronSize / jsonSize) * 100) : 0}%`);
  console.log(`Input tokens:    ${stats.inputTokens} (${tokenMode})`);
  console.log(`Output tokens:   ${stats.outputTokens} (${tokenMode})`);
  console.log(`Token reduction: ${stats.reduction}%`);
  console.log(`Schemas:         ${stats.schemas}`);
  console.log(`Dict entries:    ${stats.dictEntries}`);
  console.log(`Delta columns:   ${stats.deltaColumns}`);
  console.log(
    `Breakdown:       L1=${stats.breakdown.level1Tokens} L2=${stats.breakdown.level2Tokens} L3=${stats.breakdown.level3Tokens}`,
  );
}

async function main() {
  const { command, file, output, exactTokens, level, minSize } = parseArgs(process.argv);

  if (command === '--version' || command === '-v') {
    console.log(CLI_VERSION);
    return;
  }

  if (!command || command === '--help' || command === '-h') {
    console.log(USAGE);
    return;
  }

  switch (command) {
    case 'compress':
      await compress(file, output, level, minSize);
      break;
    case 'decompress':
      await decompress(file, output);
      break;
    case 'analyze':
      await analyzeFile(file, exactTokens);
      break;
    default:
      die(`Unknown command '${command}'. Run 'xron --help' for usage.`);
  }
}

function isCliEntrypoint(): boolean {
  const argv1 = process.argv[1];
  if (!argv1) return false;
  const norm = (p: string) => {
    let resolved = path.resolve(p);
    try {
      resolved = realpathSync(p);
    } catch {
      // Keep resolved path when realpath fails
    }
    return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
  };
  const entry = norm(argv1);
  const self = norm(fileURLToPath(import.meta.url));
  const dir = path.dirname(self);
  return entry === self || entry === path.join(dir, 'bin.js') || entry === path.join(dir, '..', 'bin.ts');
}

if (isCliEntrypoint()) {
  main().catch((err) => {
    console.error(err.message ?? err);
    process.exit(1);
  });
}
