import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { XRON, XronLevelOrAuto } from '../index.js';

function getCliVersion(): string {
  try {
    const dir = path.dirname(fileURLToPath(import.meta.url));
    const oneUp = path.resolve(dir, '../package.json');
    const twoUp = path.resolve(dir, '../../package.json');
    const pkgPath = existsSync(oneUp) ? oneUp : twoUp;
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as { version?: string };
    return pkg.version ?? '0.6.0';
  } catch {
    return '0.6.0';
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

function parseLevel(raw: string | undefined): XronLevelOrAuto {
  if (!raw || raw === 'auto') return 'auto';
  if (raw === '1') return 1;
  if (raw === '2') return 2;
  if (raw === '3') return 3;
  die(`Invalid --level '${raw}'. Expected 1, 2, 3, or auto.`);
}

function parseMinSize(raw: string | undefined): number {
  if (raw === undefined) return 0;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0) {
    die(`Invalid --min-size '${raw}'. Expected a non-negative integer.`);
  }
  return n;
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
    if (args[i] === '-o' || args[i] === '--output') {
      output = args[++i];
    } else if (args[i] === '--exact-tokens') {
      exactTokens = true;
    } else if (args[i] === '--level') {
      level = parseLevel(args[++i]);
    } else if (args[i] === '--min-size') {
      minSize = parseMinSize(args[++i]);
    } else if (!args[i].startsWith('-')) {
      file = args[i];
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

function emit(text: string, output: string | undefined) {
  if (output) {
    writeFileSync(output, text, 'utf-8');
    console.error(`Written to ${output}`);
  } else {
    process.stdout.write(text);
  }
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

main().catch((err) => {
  console.error(err.message ?? err);
  process.exit(1);
});
