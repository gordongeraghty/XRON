import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { windowsCommandLine } from '../../src/mcp/proxy.js';

const DIST_MCP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../dist/mcp.js');

/** One argument as it appears in the line. */
const quoted = (arg: string) => windowsCommandLine('c', [arg]).slice('"c '.length, -1);

describe('the cmd.exe command line', () => {
  it.each([
    ['a plain word', 'abc', '"abc"'],
    ['spaces and operators', 'a b&c|d>e<f^g(h);i,j=k!', '"a b&c|d>e<f^g(h);i,j=k!"'],
    ['an empty argument', '', '""'],
    ['inner quotes, doubled', 'he said "hi" & left', '"he said ""hi"" & left"'],
    ['percent signs', '100% %PATH%', '"100%%cd:~,% %%cd:~,%PATH%%cd:~,%"'],
    ['a trailing backslash', 'back\\', '"back\\\\"'],
    ['backslashes before a quote', 'q\\"q', '"q\\\\""q"'],
    ['other backslashes, unchanged', 'C:\\My Data\\x', '"C:\\My Data\\x"'],
    ['an outer pair of quotes, removed (0.7.1 advice)', '"a b"', '"a b"'],
    ['a single quote character', '"', '""""'],
    ['outer quotes around other quotes, kept', '"a" "b"', '"""a"" ""b"""'],
  ])('%s', (_, arg, expected) => {
    expect(quoted(arg)).toBe(expected);
  });

  it('quotes the command name only when it needs it', () => {
    expect(windowsCommandLine('npx', ['-y'])).toBe('"npx "-y""');
    expect(windowsCommandLine('C:\\tools\\a-b_c.cmd', [])).toBe('"C:\\tools\\a-b_c.cmd"');
    expect(windowsCommandLine('C:\\Program Files\\a.cmd', [])).toBe('""C:\\Program Files\\a.cmd""');
  });

  it.each(['a"&calc&".cmd', '%TEMP%.cmd'])('refuses the command name %j', name => {
    expect(() => windowsCommandLine(name, [])).toThrow(/command name/);
  });

  it.each(['a\nb', 'a\rb'])('refuses a line break (%j)', arg => {
    expect(() => windowsCommandLine('npx', [arg])).toThrow(/line break/);
  });
});

describe.runIf(process.platform === 'win32')('--wrap of a .cmd file on Windows', () => {
  const args = ['a b', 'a&b', 'x|y>z<w', '100%', '%PATH%', '%%', 'he said "hi" & left', '^caret^',
    '!bang!', 'back\\', 'sp back\\', 'q\\"q', '', 'é漢', 'a=b;c,d', '(p)', '--x=C:\\My Data\\'];
  let dir: string;

  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xron proxy '));
    fs.writeFileSync(path.join(dir, 'echo.mjs'), 'console.log(JSON.stringify(process.argv.slice(2)))');
    // Forwards its arguments the way npx.cmd does
    fs.writeFileSync(path.join(dir, 'fwd.cmd'), '@echo off\r\nnode "%~dp0echo.mjs" %*\r\n');
  });

  afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  function wrap(command: string, commandArgs: string[], cwd?: string) {
    // A bare name is found on PATH, as npx.cmd is, and not beside the caller.
    const env = { ...process.env };
    // Set by some shells and CI tools; it would hide what the proxy itself does.
    for (const name of Object.keys(env)) {
      if (/^NoDefaultCurrentDirectoryInExePath$/i.test(name)) delete env[name];
    }
    const key = Object.keys(env).find(k => k.toUpperCase() === 'PATH') ?? 'PATH';
    env[key] = `${dir}${path.delimiter}${env[key]}`;
    return new Promise<{ code: number | null; stdout: string; stderr: string }>(resolve => {
      const proc = spawn('node', [DIST_MCP, '--wrap', command, ...commandArgs], { env, cwd });
      let stdout = '';
      let stderr = '';
      proc.stdout.on('data', d => (stdout += d));
      proc.stderr.on('data', d => (stderr += d));
      proc.on('close', code => resolve({ code, stdout, stderr }));
    });
  }

  it.each(['full path with a space', 'bare name'])('passes every argument unchanged (%s)', async kind => {
    const command = kind === 'bare name' ? 'fwd.cmd' : path.join(dir, 'fwd.cmd');
    const res = await wrap(command, args);
    expect(JSON.parse(res.stdout.trim())).toEqual(args);
    expect(res.code).toBe(0);
  });

  it('does not run an npx.cmd that lies in the current folder', async () => {
    const cwd = path.join(dir, 'project');
    fs.mkdirSync(cwd);
    fs.writeFileSync(path.join(cwd, 'npx.cmd'), '@echo planted\r\n');
    fs.writeFileSync(path.join(dir, 'npx.cmd'), '@echo from PATH\r\n');
    for (const name of ['npx', 'npx.cmd', 'NPX.CMD']) {
      expect((await wrap(name, [], cwd)).stdout.trim(), name).toBe('from PATH');
    }
  });

  it('keeps the exit code of the child', async () => {
    fs.writeFileSync(path.join(dir, 'fail.cmd'), '@exit /b 7\r\n');
    expect((await wrap(path.join(dir, 'fail.cmd'), [])).code).toBe(7);
  });

  it('prints why it refuses a line break, and exits with code 1', async () => {
    const res = await wrap(path.join(dir, 'fwd.cmd'), ['a\nb']);
    expect(res.code).toBe(1);
    expect(res.stderr).toContain('line break');
    expect(res.stdout).toBe('');
  });
});
