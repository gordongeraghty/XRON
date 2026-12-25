import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawnSync, execSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFileAtomicWithBackup } from '../../src/cli/index.js';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const TMP = resolve(__dirname, '..', '.tmp-test');
const DIST_CLI = resolve(__dirname, '..', '..', 'dist', 'cli.js');
const SRC_CLI = resolve(__dirname, '..', '..', 'src', 'cli', 'index.ts');
// Matches subprocess-heavy tests on contended CI runners (e.g. macOS Intel) where
// spawning several CLI processes can exceed Vitest's 5s default.
const CLI_SUBPROCESS_TEST_TIMEOUT_MS = 20_000;

function run(...args: string[]): string {
  const quotedArgs = args.map(a => `"${a}"`).join(' ');
  const cmd = existsSync(DIST_CLI)
    ? `node "${DIST_CLI}" ${quotedArgs}`
    : `npx tsx "${SRC_CLI}" ${quotedArgs}`;
  return execSync(cmd, {
    encoding: 'utf-8',
    cwd: TMP,
    timeout: 15000,
  });
}

function runResult(...args: string[]) {
  const cmd = existsSync(DIST_CLI) ? 'node' : 'npx';
  const fullArgs = existsSync(DIST_CLI) ? [DIST_CLI, ...args] : ['tsx', SRC_CLI, ...args];
  return spawnSync(cmd, fullArgs, {
    encoding: 'utf-8',
    cwd: TMP,
    timeout: 15000,
  });
}

const SAMPLE_DATA = [
  { id: 1, name: 'Alice', role: 'admin', active: true },
  { id: 2, name: 'Bob', role: 'user', active: true },
  { id: 3, name: 'Carol', role: 'user', active: false },
  { id: 4, name: 'Dave', role: 'admin', active: true },
];

beforeAll(() => {
  mkdirSync(TMP, { recursive: true });
  writeFileSync(join(TMP, 'sample.json'), JSON.stringify(SAMPLE_DATA, null, 2));
});

afterAll(() => {
  rmSync(TMP, { recursive: true, force: true });
});

describe('xron-cli', () => {
  // 1. Help output
  it('shows help with --help', () => {
    const out = run('--help');
    expect(out).toContain('xron-cli');
    expect(out).toContain('compress');
    expect(out).toContain('decompress');
    expect(out).toContain('analyze');
  }, CLI_SUBPROCESS_TEST_TIMEOUT_MS);

  // 2. Compress outputs XRON starting with @v
  it('compresses JSON to XRON format', () => {
    const file = join(TMP, 'sample.json');
    const out = run('compress', file);
    expect(out.trim().startsWith('@v')).toBe(true);
  }, CLI_SUBPROCESS_TEST_TIMEOUT_MS);

  // 3. Compress with --output writes to file
  it('compresses to a file with -o flag', () => {
    const inFile = join(TMP, 'sample.json');
    const outFile = join(TMP, 'sample.xron');
    run('compress', inFile, '-o', outFile);
    const content = readFileSync(outFile, 'utf-8');
    expect(content.trim().startsWith('@v')).toBe(true);
  }, CLI_SUBPROCESS_TEST_TIMEOUT_MS);

  // 4. Decompress XRON back to JSON
  it('decompresses XRON back to JSON', () => {
    const inFile = join(TMP, 'sample.json');
    const xronFile = join(TMP, 'dec.xron');
    run('compress', inFile, '-o', xronFile);
    const out = run('decompress', xronFile);
    const parsed = JSON.parse(out);
    expect(Array.isArray(parsed)).toBe(true);
    expect(parsed.length).toBe(4);
  }, CLI_SUBPROCESS_TEST_TIMEOUT_MS);

  // 5. Round-trip: compress then decompress equals original
  it('round-trips losslessly', () => {
    const inFile = join(TMP, 'sample.json');
    const xronFile = join(TMP, 'rt.xron');
    const jsonFile = join(TMP, 'rt.json');
    run('compress', inFile, '-o', xronFile);
    run('decompress', xronFile, '-o', jsonFile);
    const restored = JSON.parse(readFileSync(jsonFile, 'utf-8'));
    expect(restored).toEqual(SAMPLE_DATA);
  }, CLI_SUBPROCESS_TEST_TIMEOUT_MS);

  // 6. Analyze returns valid metrics
  it('shows compression metrics with analyze', () => {
    const file = join(TMP, 'sample.json');
    const out = run('analyze', file);
    expect(out).toContain('JSON size:');
    expect(out).toContain('XRON size:');
    expect(out).toContain('Token reduction:');
    expect(out).toContain('Breakdown:');
  }, CLI_SUBPROCESS_TEST_TIMEOUT_MS);

  // 7. Handles single object (non-array) JSON
  it('compresses single-object JSON', () => {
    const file = join(TMP, 'single.json');
    writeFileSync(file, JSON.stringify({ key: 'value', num: 42 }));
    const out = run('compress', file);
    expect(out.length).toBeGreaterThan(0);
    // Round-trip
    const xronFile = join(TMP, 'single.xron');
    writeFileSync(xronFile, out);
    const restored = run('decompress', xronFile);
    expect(JSON.parse(restored)).toEqual({ key: 'value', num: 42 });
  }, CLI_SUBPROCESS_TEST_TIMEOUT_MS);

  // 8. Errors on missing file argument
  it('errors when no file argument given', () => {
    expect(() => run('compress')).toThrow();
  }, CLI_SUBPROCESS_TEST_TIMEOUT_MS);

  // 9. Errors on unknown command
  it('errors on unknown command', () => {
    expect(() => run('foobar', join(TMP, 'sample.json'))).toThrow();
  }, CLI_SUBPROCESS_TEST_TIMEOUT_MS);

  // 10. Dynamic version from package.json
  it('prints dynamic package version with --version and --help', () => {
    const pkg = JSON.parse(readFileSync(resolve(__dirname, '..', '..', 'package.json'), 'utf-8'));
    expect(run('--version').trim()).toBe(pkg.version);
    expect(run('--help')).toContain(`xron-cli v${pkg.version}`);
  }, CLI_SUBPROCESS_TEST_TIMEOUT_MS);

  // 11. Respects --min-size and --level flags
  it('respects --min-size and --level flags', () => {
    const file = join(TMP, 'sample.json');
    const rawFallback = run('compress', file, '--min-size', '5000');
    expect(JSON.parse(rawFallback)).toEqual(SAMPLE_DATA);

    const l1 = run('compress', file, '--level', '1');
    expect(l1.trim().startsWith('@v1')).toBe(true);
  }, CLI_SUBPROCESS_TEST_TIMEOUT_MS);

  // 12. Rejects missing flag values and unknown flags
  it('errors on missing flag values and unknown flags', () => {
    const file = join(TMP, 'sample.json');
    for (const flag of ['-o', '--output', '--level', '--min-size']) {
      const res = runResult('compress', file, flag);
      expect(res.status).not.toBe(0);
      expect(res.stderr).toContain(`Missing value for '${flag}'`);
    }
    const emptyLevel = runResult('compress', file, '--level', '');
    expect(emptyLevel.status).not.toBe(0);
    expect(emptyLevel.stderr).toContain("Invalid --level ''");

    const emptyMinSize = runResult('compress', file, '--min-size', '');
    expect(emptyMinSize.status).not.toBe(0);
    expect(emptyMinSize.stderr).toContain("Invalid --min-size ''");

    const unknown = runResult('compress', file, '--bogus-flag');
    expect(unknown.status).not.toBe(0);
    expect(unknown.stderr).toContain("Unknown flag '--bogus-flag'");
  }, CLI_SUBPROCESS_TEST_TIMEOUT_MS);

  // 13. Atomic -o write creates .bak only on overwrite and leaves no .tmp files
  it('writes atomically, creates .bak on overwrite, and leaves no .tmp files', () => {
    const inFile = join(TMP, 'sample.json');
    const outDir = join(TMP, 'atomic-out');
    mkdirSync(outDir, { recursive: true });
    const outFile = join(outDir, 'data.xron');
    const bakFile = `${outFile}.bak`;

    const first = runResult('compress', inFile, '-o', outFile);
    expect(first.status).toBe(0);
    expect(existsSync(bakFile)).toBe(false);
    const firstContent = readFileSync(outFile, 'utf-8');
    expect(firstContent.trim().startsWith('@v')).toBe(true);

    const second = runResult('compress', inFile, '--level', '1', '-o', outFile);
    expect(second.status).toBe(0);
    expect(readFileSync(bakFile, 'utf-8')).toBe(firstContent);
    expect(readFileSync(outFile, 'utf-8').trim().startsWith('@v1')).toBe(true);
    expect(readdirSync(outDir).filter((f) => f.endsWith('.tmp'))).toEqual([]);
  }, CLI_SUBPROCESS_TEST_TIMEOUT_MS);

  // 14. Preserves target and prior .bak with zero stale .tmp files on write failure
  it('preserves target and prior .bak with no .tmp files when output or .bak is invalid', () => {
    const inFile = join(TMP, 'sample.json');
    const failDir = join(TMP, 'atomic-fail');
    mkdirSync(failDir, { recursive: true });

    // Case A: .bak is a directory (refused before replacing target)
    const targetFile = join(failDir, 'out.xron');
    const bakDir = `${targetFile}.bak`;
    writeFileSync(targetFile, 'original-data', 'utf-8');
    mkdirSync(bakDir, { recursive: true });
    const resBakDir = runResult('compress', inFile, '-o', targetFile);
    expect(resBakDir.status).not.toBe(0);
    expect(resBakDir.stderr).toContain('non-regular backup');
    expect(readFileSync(targetFile, 'utf-8')).toBe('original-data');
    expect(readdirSync(failDir).filter((f) => f.endsWith('.tmp'))).toEqual([]);

    // Case B: target is a directory (refused without leaving .tmp)
    const targetDir = join(failDir, 'dir-target');
    mkdirSync(targetDir, { recursive: true });
    const resTargetDir = runResult('compress', inFile, '-o', targetDir);
    expect(resTargetDir.status).not.toBe(0);
    expect(resTargetDir.stderr).toContain('non-regular file');
    expect(readdirSync(failDir).filter((f) => f.endsWith('.tmp'))).toEqual([]);

    // Case C: read-only existing .bak triggers failure/rollback while preserving target & prior .bak
    const roDir = join(TMP, 'atomic-ro');
    mkdirSync(roDir, { recursive: true });
    const roTarget = join(roDir, 'ro.xron');
    const roBak = `${roTarget}.bak`;
    writeFileSync(roTarget, 'keep-target', 'utf-8');
    writeFileSync(roBak, 'keep-bak', 'utf-8');
    chmodSync(roBak, 0o444);
    try {
      const resRo = runResult('compress', inFile, '-o', roTarget);
      if (process.platform === 'win32') {
        expect(resRo.status).not.toBe(0);
      }
      if (resRo.status !== 0) {
        expect(readFileSync(roTarget, 'utf-8')).toBe('keep-target');
        expect(readFileSync(roBak, 'utf-8')).toBe('keep-bak');
      }
      expect(readdirSync(roDir).filter((f) => f.endsWith('.tmp'))).toEqual([]);
    } finally {
      chmodSync(roBak, 0o666);
    }

    // Case D: symlink target is refused when OS allows symlink creation
    const symTarget = join(failDir, 'sym.xron');
    try {
      symlinkSync(targetFile, symTarget, 'file');
    } catch {
      return;
    }
    const resSym = runResult('compress', inFile, '-o', symTarget);
    expect(resSym.status).not.toBe(0);
    expect(resSym.stderr).toContain('Refusing to write to symlink');
    expect(readFileSync(targetFile, 'utf-8')).toBe('original-data');
    expect(readdirSync(failDir).filter((f) => f.endsWith('.tmp'))).toEqual([]);
  }, CLI_SUBPROCESS_TEST_TIMEOUT_MS);

  // 15. Deterministic rollback on second rename (renameBak) EPERM
  it('rolls back target and preserves prior .bak with no .tmp files when renameBak throws EPERM', () => {
    const rbDir = join(TMP, 'atomic-rollback');
    mkdirSync(rbDir, { recursive: true });
    const rbTarget = join(rbDir, 'data.xron');
    const rbBak = `${rbTarget}.bak`;
    writeFileSync(rbTarget, 'orig-target', 'utf-8');
    writeFileSync(rbBak, 'orig-bak', 'utf-8');

    let calls = 0;
    const failingRename: typeof renameSync = (from, to) => {
      calls++;
      if (calls === 2) {
        const err = new Error('EPERM: simulated renameBak failure') as NodeJS.ErrnoException;
        err.code = 'EPERM';
        throw err;
      }
      renameSync(from, to);
    };

    expect(() =>
      writeFileAtomicWithBackup(rbTarget, 'new-target', { renameSync: failingRename }),
    ).toThrow(/EPERM: simulated renameBak failure/);
    expect(calls).toBe(3);
    expect(readFileSync(rbTarget, 'utf-8')).toBe('orig-target');
    expect(readFileSync(rbBak, 'utf-8')).toBe('orig-bak');
    expect(readdirSync(rbDir).filter((f) => f.endsWith('.tmp'))).toEqual([]);
  });

  // 16. Double failure (renameBak + rollback both throw) preserves bakTmpPath on disk
  it('keeps bakTmpPath on disk and reports it when both renameBak and rollback fail', () => {
    const dfDir = join(TMP, 'atomic-double-fail');
    mkdirSync(dfDir, { recursive: true });
    const dfTarget = join(dfDir, 'data.xron');
    const dfBak = `${dfTarget}.bak`;
    writeFileSync(dfTarget, 'prior-target', 'utf-8');
    writeFileSync(dfBak, 'prior-bak', 'utf-8');

    let calls = 0;
    const doubleFailRename: typeof renameSync = (from, to) => {
      calls++;
      if (calls === 2) {
        const err = new Error('EPERM: simulated renameBak failure') as NodeJS.ErrnoException;
        err.code = 'EPERM';
        throw err;
      }
      if (calls === 3) {
        const err = new Error('EACCES: simulated rollback failure') as NodeJS.ErrnoException;
        err.code = 'EACCES';
        throw err;
      }
      renameSync(from, to);
    };

    try {
      let caught: Error | undefined;
      try {
        writeFileAtomicWithBackup(dfTarget, 'new-target', { renameSync: doubleFailRename });
      } catch (err) {
        caught = err as Error;
      }
      expect(caught).toBeDefined();
      expect(calls).toBe(3);
      const bakTmpFiles = readdirSync(dfDir).filter((f) => f.endsWith('.bak.tmp'));
      expect(bakTmpFiles).toHaveLength(1);
      const bakTmpPath = join(dfDir, bakTmpFiles[0]);
      expect(caught!.message).toContain(bakTmpPath);
      expect(readFileSync(bakTmpPath, 'utf-8')).toBe('prior-target');
      expect(readFileSync(dfBak, 'utf-8')).toBe('prior-bak');
    } finally {
      rmSync(dfDir, { recursive: true, force: true });
    }
  });
});
