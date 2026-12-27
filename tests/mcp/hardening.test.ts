import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { XRON } from '../../src/index.js';
import {
  MAX_INPUT_BYTES,
  compressToolContentItems,
  handleStandaloneToolCall,
  resolveWorkspaceSafePath,
} from '../../src/mcp/tools.js';
import { crc32Hex } from '../../src/utils/crc32.js';
import { within } from '../within.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TMP_DIR = path.resolve(__dirname, '../.tmp-mcp-hardening');
const origCwd = process.cwd();

describe('xron-mcp hardening', () => {
  beforeAll(() => {
    fs.mkdirSync(TMP_DIR, { recursive: true });
    fs.writeFileSync(path.join(TMP_DIR, 'safe.json'), JSON.stringify([{ id: 1, name: 'ok' }]), 'utf8');
    fs.writeFileSync(path.join(TMP_DIR, '.env'), 'SECRET=1', 'utf8');
    fs.writeFileSync(path.join(TMP_DIR, 'server.key'), 'KEYDATA', 'utf8');
    const fd = fs.openSync(path.join(TMP_DIR, 'huge.json'), 'w');
    fs.ftruncateSync(fd, MAX_INPUT_BYTES + 1);
    fs.closeSync(fd);
    process.chdir(TMP_DIR);
  });

  afterAll(() => {
    process.chdir(origCwd);
    fs.rmSync(TMP_DIR, { recursive: true, force: true });
  });

  it('enforces the 10 MB byte cap on json_text, file_path, and xron_decompress', async () => {
    const oversizedText = 'a'.repeat(MAX_INPUT_BYTES + 1);
    const compressTextRes = await handleStandaloneToolCall('xron_compress', {
      json_text: oversizedText,
    });
    expect(compressTextRes.isError).toBe(true);
    expect(compressTextRes.content[0].text).toContain(`${MAX_INPUT_BYTES} byte limit`);

    const analyzeTextRes = await handleStandaloneToolCall('xron_analyze', {
      json_text: oversizedText,
    });
    expect(analyzeTextRes.isError).toBe(true);
    expect(analyzeTextRes.content[0].text).toContain(`${MAX_INPUT_BYTES} byte limit`);

    // Multi-byte UTF-8 under 10M code units but over 10 MB in UTF-8 bytes
    const oversizedUtf8 = 'é'.repeat(Math.floor(MAX_INPUT_BYTES / 2) + 1);
    expect(oversizedUtf8.length).toBeLessThan(MAX_INPUT_BYTES);
    const utf8Res = await handleStandaloneToolCall('xron_compress', {
      json_text: oversizedUtf8,
    });
    expect(utf8Res.isError).toBe(true);
    expect(utf8Res.content[0].text).toContain(`${MAX_INPUT_BYTES} byte limit`);

    const fileRes = await handleStandaloneToolCall('xron_compress', {
      file_path: 'huge.json',
    });
    expect(fileRes.isError).toBe(true);
    expect(fileRes.content[0].text).toContain(`${MAX_INPUT_BYTES} byte limit`);

    const decompressRes = await handleStandaloneToolCall('xron_decompress', {
      xron_text: oversizedText,
    });
    expect(decompressRes.isError).toBe(true);
    expect(decompressRes.content[0].text).toContain(`${MAX_INPUT_BYTES} byte limit`);
  });

  it('blocks sensitive filenames case-insensitively and allows normal workspace files', () => {
    const blocked = [
      '.env',
      '.env.local',
      '.ENV',
      '.Env.Production',
      'key.pem',
      'CERT.PEM',
      'server.key',
      'PRIVATE.KEY',
      'id_rsa',
      'ID_RSA.pub',
      'id_ed25519',
      'ID_ED25519.pub',
      '.npmrc',
      '.NPMRC',
      'nested/.env.secret',
    ];
    for (const rel of blocked) {
      expect(() => resolveWorkspaceSafePath(rel)).toThrow(/Access denied: reading sensitive file/);
    }
    expect(resolveWorkspaceSafePath('safe.json')).toBe(
      fs.realpathSync(path.join(TMP_DIR, 'safe.json')),
    );
  });

  it('blocks symlinks targeting sensitive files', () => {
    const linkPath = path.join(TMP_DIR, 'innocent.json');
    let created = false;
    try {
      fs.symlinkSync(path.join(TMP_DIR, '.env'), linkPath, 'file');
      created = true;
    } catch {
      // Skip symlink assertion only when OS forbids unprivileged file symlinks
      return;
    }
    if (created) {
      expect(() => resolveWorkspaceSafePath('innocent.json')).toThrow(
        /Access denied: reading sensitive file/,
      );
    }
  });

  it('validates inputSchema strictly for standalone tool calls', async () => {
    const badCalls: Array<[string, Record<string, unknown>, RegExp]> = [
      ['xron_decompress', {}, /missing required property 'xron_text'/],
      ['xron_decompress', { xron_text: 42 }, /'xron_text' must be a string/],
      ['xron_decompress', { xron_text: '@v1', pretty: 'yes' }, /'pretty' must be a boolean/],
      ['xron_decompress', { xron_text: '@v1', extra: 1 }, /unknown property 'extra'/],
      ['xron_compress', { json_text: 123 }, /'json_text' must be a string/],
      ['xron_compress', { file_path: ['safe.json'] }, /'file_path' must be a string/],
      ['xron_compress', { json_text: '{}', level: '9' }, /'level' must be one of/],
      ['xron_compress', { json_text: '{}', level: 1 }, /'level' must be a string/],
      ['xron_compress', { json_text: '{}', min_compress_size: 1.5 }, /must be an integer/],
      ['xron_compress', { json_text: '{}', min_compress_size: -1 }, /must be >= 0/],
      ['xron_compress', { json_text: '{}', min_compress_size: 1048577 }, /must be <= 1048576/],
      ['xron_compress', { json_text: '{}', unknown_key: true }, /unknown property 'unknown_key'/],
      ['xron_analyze', { json_text: null }, /'json_text' must be a string/],
      ['xron_analyze', [] as unknown as Record<string, unknown>, /expected an object/],
    ];
    for (const [tool, args, pattern] of badCalls) {
      const res = await handleStandaloneToolCall(tool, args);
      expect(res.isError).toBe(true);
      expect(res.content[0].text).toMatch(pattern);
    }

    const validRes = await handleStandaloneToolCall('xron_compress', {
      file_path: 'safe.json',
      level: '1',
      min_compress_size: 0,
    });
    expect(validRes.isError).toBeUndefined();
  });

  it.runIf(process.platform === 'win32')('refuses other Windows spellings of a sensitive file', () => {
    fs.writeFileSync(path.join(TMP_DIR, 'service.key'), 'KEYDATA', 'utf8');
    const spellings = ['.env::$DATA', 'service.key::$DATA', '.env/', '.env\\.'];
    // The 8.3 short name, on disks that make one.
    if (fs.existsSync(path.join(TMP_DIR, 'ENV~1'))) spellings.push('ENV~1');
    for (const spelling of spellings) {
      expect(() => resolveWorkspaceSafePath(spelling), spelling).toThrow(
        /Access denied: reading sensitive file/,
      );
    }
  });

  it('does not quote a file that is not JSON in its error', async () => {
    fs.writeFileSync(path.join(TMP_DIR, 'notes.txt'), 'hunter2-made-up-secret', 'utf8');
    for (const tool of ['xron_compress', 'xron_analyze']) {
      const res = await handleStandaloneToolCall(tool, { file_path: 'notes.txt' });
      expect(res.isError).toBe(true);
      expect(res.content[0].text).toBe('Error: file_path is not valid JSON');
    }
  });

  it('refuses XRON it cannot verify', async () => {
    const doc = XRON.stringify([{ id: 1, name: 'a' }, { id: 2, name: 'b' }], { level: 2 });
    const [version, checksum, ...rest] = doc.split('\n');
    const bad = [
      [version, ...rest].join('\n'),
      [version, '@C zzz', ...rest].join('\n'),
      [version, rest[0], checksum, ...rest.slice(1)].join('\n'),
      [checksum, version, ...rest].join('\n'),
      ['@A 1 1', '1'].join('\n'),
      `[XRON hint]\n${[version, ...rest].join('\n')}`,
    ];
    for (const xron_text of bad) {
      const res = await handleStandaloneToolCall('xron_decompress', { xron_text });
      expect(res.isError, xron_text).toBe(true);
    }
    for (const xron_text of [doc, '[1,2]', '{"a":1}', 'null', '42', 'plain words', '"@quoted"']) {
      const res = await handleStandaloneToolCall('xron_decompress', { xron_text });
      expect(res.isError, xron_text).toBeUndefined();
    }
  });

  it('limits how far xron_decompress may expand a document', async () => {
    const value = 'x'.repeat(1_000_000);
    const body = `@D: ${value}\n@A 1 101\n${Array(101).fill('$0').join(', ')}`;
    const payload = `@v2\n${body}`;
    const xron_text = `@v2\n@C ${crc32Hex(payload)}\n${body}`;
    const res = await handleStandaloneToolCall('xron_decompress', { xron_text });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain('Maximum decoded length exceeded');
  });

  it('returns an oversized content item unchanged', () => {
    const rows = Array.from({ length: 20 }, (_, i) => ({ identifier: i, name: 'alpha' }));
    const text = '[' + ' '.repeat(MAX_INPUT_BYTES) + JSON.stringify(rows).slice(1);
    const items = [{ type: 'text', text }];
    // Compared as a boolean: a failing toBe would diff 10 MB of text.
    expect(compressToolContentItems(items)[0] === items[0]).toBe(true);
  });

  it('removes one trailing xron_meta comment before decompressing', async () => {
    const rows = [{ id: 1, name: 'ok' }];
    const xron_text = `${JSON.stringify(rows)}\n\n<!-- xron_meta: {"used_xron":false} -->\n`;
    const res = await handleStandaloneToolCall('xron_decompress', { xron_text });
    expect(res.content[0].text).toBe(JSON.stringify(rows));
  });

  it('looks for that comment in linear time', async () => {
    const xron_text = '[' + '\n\n<!-- xron_meta: '.repeat(40_000);
    // The tool does all its work before it returns the promise.
    const reply = within(2000, () => handleStandaloneToolCall('xron_decompress', { xron_text }));
    await reply;
  });
});
