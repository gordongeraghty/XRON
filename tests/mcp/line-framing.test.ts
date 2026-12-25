import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { fileURLToPath } from 'node:url';
import { readNewlineLines } from '../../src/mcp/proxy.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_MCP = path.resolve(__dirname, '../../dist/mcp.js');
const TMP_DIR = path.resolve(__dirname, '../.tmp-mcp-line-framing');
const MOCK_UPSTREAM = path.join(TMP_DIR, 'mock-upstream.mjs');

/** Read newline-delimited lines from a stream without node:readline (which splits on U+2028/U+2029). */
function readAllNewlineLines(stream: NodeJS.ReadableStream): Promise<string[]> {
  return new Promise((resolve, reject) => {
    const decoder = new StringDecoder('utf8');
    let buffer = '';
    const lines: string[] = [];

    stream.on('data', (chunk: Buffer | string) => {
      buffer += typeof chunk === 'string' ? chunk : decoder.write(chunk);
      let idx = buffer.indexOf('\n');
      while (idx !== -1) {
        let line = buffer.slice(0, idx);
        if (line.endsWith('\r')) line = line.slice(0, -1);
        lines.push(line);
        buffer = buffer.slice(idx + 1);
        idx = buffer.indexOf('\n');
      }
    });

    stream.on('end', () => {
      buffer += decoder.end();
      if (buffer.length > 0) {
        lines.push(buffer.endsWith('\r') ? buffer.slice(0, -1) : buffer);
      }
      resolve(lines);
    });

    stream.on('error', reject);
  });
}

function collectStdio(proc: ReturnType<typeof spawn>): {
  stdout: Promise<string[]>;
  stderr: Promise<string>;
} {
  const stderr = new Promise<string>((resolve) => {
    const chunks: string[] = [];
    proc.stderr!.on('data', (c) => chunks.push(c.toString('utf8')));
    proc.stderr!.on('end', () => resolve(chunks.join('')));
  });
  return { stdout: readAllNewlineLines(proc.stdout!), stderr };
}

function waitForExit(proc: ReturnType<typeof spawn>): Promise<number | null> {
  return new Promise((resolve) => {
    if (proc.exitCode !== null) {
      resolve(proc.exitCode);
      return;
    }
    proc.on('close', (code) => resolve(code));
  });
}

describe('MCP newline-only message framing (U+2028 / U+2029 and chunk boundaries)', () => {
  beforeAll(() => {
    fs.mkdirSync(TMP_DIR, { recursive: true });
    // Mock upstream uses raw newline splitting (no readline) so test isolates xron-mcp behavior.
    fs.writeFileSync(
      MOCK_UPSTREAM,
      `import { StringDecoder } from 'node:string_decoder';

const decoder = new StringDecoder('utf8');
let buffer = '';

function handleLine(line) {
  const trimmed = line.trim();
  if (!trimmed) return;
  const req = JSON.parse(trimmed);
  if (req.id === undefined) return;
  if (req.method === 'initialize') {
    process.stdout.write(JSON.stringify({
      jsonrpc: '2.0',
      id: req.id,
      result: { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'mock-ls', version: '1.0.0' } },
    }) + '\\n');
    return;
  }
  if (req.method === 'tools/call') {
    const rawFromFlag = req.params?.arguments?.emitRawSeparators === true;
    const text = rawFromFlag
      ? 'reply-before\\u2028reply-mid\\u2029reply-after'
      : (req.params?.arguments?.echo ?? '');
    const ending = req.params?.arguments?.ending ?? '\\n';
    process.stdout.write(JSON.stringify({
      jsonrpc: '2.0',
      id: req.id,
      result: { content: [{ type: 'text', text }] },
    }) + ending);
    return;
  }
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { echoed: req.params } }) + '\\n');
}

process.stdin.on('data', (chunk) => {
  buffer += decoder.write(chunk);
  let idx = buffer.indexOf('\\n');
  while (idx !== -1) {
    let line = buffer.slice(0, idx);
    if (line.endsWith('\\r')) line = line.slice(0, -1);
    handleLine(line);
    buffer = buffer.slice(idx + 1);
    idx = buffer.indexOf('\\n');
  }
});

process.stdin.on('end', () => {
  buffer += decoder.end();
  if (buffer.length > 0) {
    handleLine(buffer.endsWith('\\r') ? buffer.slice(0, -1) : buffer);
  }
});
`,
      'utf8',
    );
  });

  afterAll(() => {
    fs.rmSync(TMP_DIR, { recursive: true, force: true });
  });

  it('preserves raw U+2028 and U+2029 emitted only by an upstream tool reply through --wrap proxy', async () => {
    const proc = spawn('node', [DIST_MCP, '--wrap', 'node', MOCK_UPSTREAM], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    const { stdout, stderr } = collectStdio(proc);

    proc.stdin!.write(
      `${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'echo', arguments: { emitRawSeparators: true } } })}\n`,
    );
    proc.stdin!.end();

    const [lines, errText, exitCode] = await Promise.all([stdout, stderr, waitForExit(proc)]);
    expect(exitCode).toBe(0);
    expect(errText).toBe('');

    const parsed = lines.filter((l) => l.trim().length > 0).map((l) => JSON.parse(l));
    expect(parsed).toHaveLength(1);
    expect(parsed[0].id).toBe(1);
    expect(parsed[0].result.content[0].text).toBe('reply-before\u2028reply-mid\u2029reply-after');
  });

  it('preserves raw U+2028 and U+2029 in requests and tool replies through --wrap proxy', async () => {
    const proc = spawn('node', [DIST_MCP, '--wrap', 'node', MOCK_UPSTREAM], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    const { stdout, stderr } = collectStdio(proc);
    const payload = 'before\u2028middle\u2029after';

    proc.stdin!.write(
      `${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } })}\n`,
    );
    proc.stdin!.write(
      `${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'echo', arguments: { echo: payload } } })}\n`,
    );
    proc.stdin!.end();

    const [lines, errText, exitCode] = await Promise.all([stdout, stderr, waitForExit(proc)]);
    expect(exitCode).toBe(0);
    expect(errText).toBe('');

    const parsed = lines.filter((l) => l.trim().length > 0).map((l) => JSON.parse(l));
    expect(parsed).toHaveLength(2);
    expect(parsed[0].id).toBe(1);
    expect(parsed[1].id).toBe(2);
    expect(parsed[1].result.content[0].text).toBe(payload);
  });

  it('preserves raw U+2028 and U+2029 in standalone mode', async () => {
    const proc = spawn('node', [DIST_MCP], { stdio: ['pipe', 'pipe', 'pipe'] });
    const { stdout, stderr } = collectStdio(proc);
    const payload = 'alpha\u2028beta\u2029gamma';

    proc.stdin!.write(
      `${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping', params: { note: payload } })}\n`,
    );
    proc.stdin!.write(
      `${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '2025-06-18' } })}\n`,
    );
    proc.stdin!.end();

    const [lines, errText, exitCode] = await Promise.all([stdout, stderr, waitForExit(proc)]);
    expect(exitCode).toBe(0);
    expect(errText).toBe('');

    const parsed = lines.filter((l) => l.trim().length > 0).map((l) => JSON.parse(l));
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toEqual({ jsonrpc: '2.0', id: 1, result: {} });
    expect(parsed[1].id).toBe(2);
  });

  it('handles CRLF, multi-chunk split, split multi-byte UTF-8, multiple messages in one chunk, and final message without newline', async () => {
    const proc = spawn('node', [DIST_MCP, '--wrap', 'node', MOCK_UPSTREAM], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    const { stdout, stderr } = collectStdio(proc);

    const msg1 = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'echo', arguments: { echo: 'crlf\u2028ok', ending: '\r\n' } } });
    const msg2 = JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'echo', arguments: { echo: 'split-🚀-\u2028-\u2029-end' } } });
    const msg3 = JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'echo', arguments: { echo: 'batch-1' } } });
    const msg4 = JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'echo', arguments: { echo: 'batch-2\u2029ok' } } });
    const msg5 = JSON.stringify({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'echo', arguments: { echo: 'no-trailing-nl', ending: '' } } });

    // 1. CRLF
    proc.stdin!.write(`${msg1}\r\n`);

    // 2. Single message split across multiple chunks, cutting right through multi-byte UTF-8 bytes
    const buf2 = Buffer.from(`${msg2}\n`, 'utf8');
    const rocketIdx = buf2.indexOf(Buffer.from('🚀', 'utf8'));
    const lsIdx = buf2.indexOf(Buffer.from('\u2028', 'utf8'));
    const psIdx = buf2.indexOf(Buffer.from('\u2029', 'utf8'));
    const cuts = [0, rocketIdx + 2, lsIdx + 1, psIdx + 2, buf2.length];
    for (let i = 0; i < cuts.length - 1; i++) {
      proc.stdin!.write(buf2.subarray(cuts[i], cuts[i + 1]));
      await new Promise((r) => setTimeout(r, 15));
    }

    // 3 & 4. Multiple messages in a single chunk
    proc.stdin!.write(`${msg3}\n${msg4}\n`);

    // 5. Final message with no trailing newline
    proc.stdin!.write(msg5);
    proc.stdin!.end();

    const [lines, errText, exitCode] = await Promise.all([stdout, stderr, waitForExit(proc)]);
    expect(exitCode).toBe(0);
    expect(errText).toBe('');

    const parsed = lines.filter((l) => l.trim().length > 0).map((l) => JSON.parse(l));
    expect(parsed).toHaveLength(5);
    expect(parsed[0].result.content[0].text).toBe('crlf\u2028ok');
    expect(parsed[1].result.content[0].text).toBe('split-🚀-\u2028-\u2029-end');
    expect(parsed[2].result.content[0].text).toBe('batch-1');
    expect(parsed[3].result.content[0].text).toBe('batch-2\u2029ok');
    expect(parsed[4].result.content[0].text).toBe('no-trailing-nl');
  });
});

describe('readNewlineLines framing and scaling', () => {
  function createMockStream(): NodeJS.ReadableStream & EventEmitter {
    return new EventEmitter() as NodeJS.ReadableStream & EventEmitter;
  }

  it('strips \\r when \\r ends chunk 1 and \\n starts chunk 2', () => {
    const stream = createMockStream();
    const lines: string[] = [];
    let closed = 0;

    readNewlineLines(stream, (line) => lines.push(line), () => { closed += 1; });

    stream.emit('data', 'first-line\r');
    stream.emit('data', '\nsecond-line\r');
    stream.emit('data', '\n');
    stream.emit('end');

    expect(lines).toEqual(['first-line', 'second-line']);
    expect(closed).toBe(1);
  });

  it('handles CRLF, empty chunks, split multi-byte UTF-8, multiple messages per chunk, and final line without trailing \\n', () => {
    const stream = createMockStream();
    const lines: string[] = [];
    let closed = 0;

    readNewlineLines(stream, (line) => lines.push(line), () => { closed += 1; });

    stream.emit('data', '');
    stream.emit('data', Buffer.alloc(0));
    stream.emit('data', 'crlf\u2028ok\r\n');

    const utf8 = Buffer.from('split-🚀-\u2028-\u2029-end\n', 'utf8');
    const rocketIdx = utf8.indexOf(Buffer.from('🚀', 'utf8'));
    const lsIdx = utf8.indexOf(Buffer.from('\u2028', 'utf8'));
    const psIdx = utf8.indexOf(Buffer.from('\u2029', 'utf8'));
    const cuts = [0, rocketIdx + 1, rocketIdx + 2, rocketIdx + 3, lsIdx + 1, psIdx + 2, utf8.length];
    for (let i = 0; i < cuts.length - 1; i++) {
      stream.emit('data', utf8.subarray(cuts[i], cuts[i + 1]));
    }

    stream.emit('data', '');
    stream.emit('data', Buffer.alloc(0));
    stream.emit('data', 'batch-1\nbatch-2\u2029ok\n');
    stream.emit('data', 'trailing-without-newline');
    stream.emit('end');

    expect(lines).toEqual([
      'crlf\u2028ok',
      'split-🚀-\u2028-\u2029-end',
      'batch-1',
      'batch-2\u2029ok',
      'trailing-without-newline',
    ]);
    expect(closed).toBe(1);
  });

  it('handles a 2 MB single-line payload delivered in 2,000 x 1 KB chunks without O(N^2) rescanning', () => {
    const stream = createMockStream();
    const lines: string[] = [];
    let closed = 0;

    const chunkCount = 2000;
    const chunkSize = 1024;
    const chunk = Buffer.alloc(chunkSize, 'a');
    const expectedLen = chunkCount * chunkSize;

    readNewlineLines(stream, (line) => lines.push(line), () => { closed += 1; });

    const start = performance.now();
    for (let i = 0; i < chunkCount; i++) {
      stream.emit('data', chunk);
    }
    stream.emit('data', Buffer.from('\n', 'utf8'));
    stream.emit('end');
    const elapsedMs = performance.now() - start;

    expect(lines).toHaveLength(1);
    expect(lines[0].length).toBe(expectedLen);
    expect(lines[0].startsWith('aaaa')).toBe(true);
    expect(lines[0].endsWith('aaaa')).toBe(true);
    expect(closed).toBe(1);
    expect(elapsedMs).toBeLessThan(250);
  });
});
