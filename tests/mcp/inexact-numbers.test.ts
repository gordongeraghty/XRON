import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compressToolContentItems, handleStandaloneToolCall } from '../../src/mcp/tools.js';
import { holdsInexactNumber } from '../../src/utils/json-numbers.js';

const DIST_CLI = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../dist/cli.js');

/** A table that compresses, with `literal` written as each row's id. */
const table = (literal: string) =>
  '[' +
  Array.from({ length: 12 }, (_, i) => `{"id":${literal},"name":"Campaign Number ${i}","status":"ACTIVE_STATUS"}`).join(',') +
  ']';

describe('numbers that JavaScript cannot keep', () => {
  it.each([
    '1234567890123456789', '9007199254740993', '-9007199254740993', '1e999', '-1E999', '1e-400',
    '0.123456789012345678', '1.23456789012345678e5', '123456789012345678.0',
  ])('finds %s', literal => {
    expect(holdsInexactNumber(`{"a":[${literal}]}`)).toBe(true);
  });

  it.each([
    '0', '-0', '0.000', '0e5', '9007199254740992', '100000000000000000000', '12.5', '1e5', '1.5E-7',
    '0.000012345678901234567', '0.12345678901234567', '1.50000000000000000000',
    '"1234567890123456789"', '"a \\" 1e999"', '"\\\\", "1e999"',
  ])('accepts %s', literal => {
    expect(holdsInexactNumber(`{"a":[${literal}]}`)).toBe(false);
  });

  it('returns a tool reply item with such a number unchanged', () => {
    const items = [{ type: 'text', text: table('1234567890123456789') }];
    expect(compressToolContentItems(items)[0]).toBe(items[0]);
  });

  it('xron_compress returns the JSON text unchanged at level auto', async () => {
    const json_text = table('1234567890123456789');
    const res = await handleStandaloneToolCall('xron_compress', { json_text });
    expect(res).toEqual({ content: [{ type: 'text', text: json_text }] });
  });

  it.each(['1', '2', '3'])('xron_compress refuses level %s', async level => {
    const res = await handleStandaloneToolCall('xron_compress', { json_text: table('1e999'), level });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toMatch(/as strings/);
  });

  const compress = (input: string, ...args: string[]) =>
    spawnSync('node', [DIST_CLI, 'compress', ...args], { input, encoding: 'utf-8' });

  it('CLI compress returns the JSON text unchanged at level auto', () => {
    const input = table('1234567890123456789');
    const res = compress(input);
    expect(res.stdout).toBe(input);
    expect(res.status).toBe(0);
  });

  it('CLI compress refuses a level', () => {
    const res = compress(table('1234567890123456789'), '--level', '2');
    expect(res.status).toBe(1);
    expect(res.stderr).toMatch(/as strings/);
    expect(res.stdout).toBe('');
  });
});
