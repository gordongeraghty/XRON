import { describe, it, expect, vi } from 'vitest';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleStandaloneToolCall, resolveWorkspaceSafePath } from '../../src/mcp/tools.js';
import { XRON } from '../../src/index.js';
import { crc32Hex } from '../../src/utils/crc32.js';

// Slow CI machines need more than the usual 5 seconds.
vi.setConfig({ testTimeout: 120_000 });

const DIST_MCP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../dist/mcp.js');

describe('xron_decompress output size', () => {
  it('refuses JSON text longer than the decoded limit', async () => {
    // 20,000,000 decoded characters that each take 6 in JSON
    const body = `@D: "${'\x01'.repeat(1_000_000)}"\n[${Array(20).fill('$0').join(', ')}]`;
    const res = await handleStandaloneToolCall('xron_decompress', {
      xron_text: `@v2\n@C ${crc32Hex(`@v2\n${body}`)}\n${body}`,
    });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain('Maximum decoded length exceeded');
  });
});

describe('xron_decompress limits', () => {
  it('reads back a table of one-value rows from nearly 10 MB of JSON', async () => {
    const xron_text = XRON.stringify(Array(2_400_000).fill([1]), { level: 2 });
    const res = await handleStandaloneToolCall('xron_decompress', { xron_text });
    expect(res.isError).toBeUndefined();
  });

  it('says so when there is only a legend line', async () => {
    const res = await handleStandaloneToolCall('xron_decompress', { xron_text: '[XRON hint only' });
    expect(res.content[0].text).toContain('no document');
  });
});

describe('standalone server', () => {
  it('answers with an error, and keeps running, when a reply cannot be written', async () => {
    const proc = spawn('node', [DIST_MCP]);
    let out = '';
    proc.stdout.setEncoding('utf8').on('data', d => (out += d));
    const closed = new Promise(resolve => proc.on('close', resolve));
    const id = '['.repeat(100_000) + ']'.repeat(100_000);
    proc.stdin.end(
      `{"jsonrpc":"2.0","id":${id},"method":"ping"}\n{"jsonrpc":"2.0","id":2,"method":"ping"}\n`,
    );
    expect(await closed).toBe(0);
    const replies = out.trim().split('\n').map(line => JSON.parse(line));
    expect(replies).toHaveLength(2);
    expect(replies).toEqual(expect.arrayContaining([
      { jsonrpc: '2.0', id: null, error: expect.objectContaining({ code: -32603 }) },
      { jsonrpc: '2.0', id: 2, result: {} },
    ]));
  });
});

describe('a large last reply', () => {
  // On macOS and Linux the pipe is still being written when the input ends.
  const long = `["${'z'.repeat(1_000_000)}"]`;

  async function lastReply(args: string[], request: object) {
    const proc = spawn('node', [DIST_MCP, ...args]);
    const closed = new Promise(resolve => proc.on('close', resolve));
    proc.stdin.end(`${JSON.stringify(request)}\n`);
    // A slow reader: nothing is read until the pipe is full. The listener comes
    // first, because Node drops what nobody listens for once the child has ended.
    const chunks: Buffer[] = [];
    proc.stdout.on('data', d => chunks.push(d));
    proc.stdout.pause();
    await new Promise(resolve => setTimeout(resolve, 1000));
    proc.stdout.resume();
    expect(await closed).toBe(0);
    return JSON.parse(Buffer.concat(chunks).toString('utf8')).result.content[0].text as string;
  }

  it('is written whole by the standalone server', async () => {
    const request = { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'xron_compress', arguments: { json_text: long } } };
    expect((await lastReply([], request)).length).toBeGreaterThan(1_000_000);
  });

  it('is written whole by the proxy when the wrapped server stops', async () => {
    const upstream = `process.stdin.once('data', () => {
      const text = '["' + 'z'.repeat(1000000) + '"]';
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text }] } }) + '\\n', () => process.exit(0));
    });`;
    const request = { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'x' } };
    expect((await lastReply(['--wrap', 'node', '-e', upstream], request)).length).toBeGreaterThan(1_000_000);
  });
});

describe.runIf(process.platform === 'win32')('file_path naming a stream', () => {
  it('is refused', () => {
    const dir = fs.mkdtempSync(path.join(process.cwd(), 'tests', '.tmp-stream-'));
    try {
      const file = path.join(dir, 'data.json');
      fs.writeFileSync(file, '{}');
      fs.writeFileSync(`${file}:hidden`, '{}');
      expect(() => resolveWorkspaceSafePath(`${file}:hidden`)).toThrow(/named stream/);
      expect(() => resolveWorkspaceSafePath(file)).not.toThrow();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
