import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { XRON } from '../../src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_MCP = path.resolve(__dirname, '../../dist/mcp.js');
const TMP_DIR = path.resolve(__dirname, '../.tmp-mcp-test');
const MOCK_UPSTREAM = path.join(TMP_DIR, 'mock-upstream.mjs');

function rpcCall(
  proc: ReturnType<typeof spawn>,
  messages: unknown[],
  expectedResponses: number,
): Promise<any[]> {
  return new Promise((resolve, reject) => {
    const out: any[] = [];
    const rl = readline.createInterface({ input: proc.stdout!, crlfDelay: Infinity });
    const timer = setTimeout(() => {
      rl.close();
      reject(new Error(`Timed out waiting for ${expectedResponses} responses, got ${out.length}`));
    }, 8000);

    rl.on('line', (line) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      out.push(JSON.parse(trimmed));
      if (out.length >= expectedResponses) {
        clearTimeout(timer);
        rl.close();
        resolve(out);
      }
    });

    for (const msg of messages) {
      proc.stdin!.write(`${JSON.stringify(msg)}\n`);
    }
  });
}

describe('xron-mcp v0.3.0 stdio integration', () => {
  beforeAll(() => {
    fs.mkdirSync(TMP_DIR, { recursive: true });
    fs.writeFileSync(
      MOCK_UPSTREAM,
      `import readline from 'node:readline';
const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
const bigRows = Array.from({ length: 40 }, (_, i) => ({
  id: 1000 + i,
  campaign: 'AU_Brand_Exact_' + (i % 3),
  channel: 'SEARCH',
  clicks: 120 + i * 3,
  cost_aud: 45.5,
}));
rl.on('line', (line) => {
  if (!line.trim()) return;
  const req = JSON.parse(line);
  if (Array.isArray(req)) {
    process.stdout.write(JSON.stringify(req.map((r) => ({ jsonrpc: '2.0', id: r.id, result: { tools: [{ name: 'batched', inputSchema: { type: 'object' }, outputSchema: { type: 'object' } }], nextCursor: 'n' } }))) + '\\n');
    return;
  }
  if (req.id === undefined) return;
  if (req.method === 'initialize') {
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'mock-up', version: '1.0.0' } } }) + '\\n');
    return;
  }
  if (req.method === 'tools/list') {
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { tools: [{ name: 'big_query', description: 'big', inputSchema: { type: 'object' }, outputSchema: { type: 'object', required: ['rows'] } }, { name: 'tiny_ack', description: 'tiny', inputSchema: { type: 'object' } }, { name: 'err_tool', description: 'err', inputSchema: { type: 'object' } }] } }) + '\\n');
    return;
  }
  if (req.method === 'tools/call') {
    const name = req.params?.name;
    if (name === 'tiny_ack') {
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { content: [{ type: 'text', text: '{"a":1}' }] } }) + '\\n');
      return;
    }
    if (name === 'err_tool') {
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { isError: true, content: [{ type: 'text', text: JSON.stringify(bigRows) }] } }) + '\\n');
      return;
    }
    const text = { type: 'text', text: JSON.stringify(bigRows) };
    const variants = {
      same_data: { content: [text], structuredContent: bigRows },
      same_data_beside_image: { content: [{ type: 'image', data: 'AA==', mimeType: 'image/png' }, text], structuredContent: { rows: bigRows } },
      same_text: { content: [text], structuredContent: { content: text.text } },
      other_text: { content: [text], structuredContent: { content: 'a summary' } },
      other_data: { content: [text], structuredContent: { rows: bigRows.slice(1) } },
      extra_key: { content: [text], structuredContent: { rows: bigRows, total: 40 } },
      two_texts: { content: [text, text], structuredContent: { rows: bigRows } },
    };
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: variants[name] ?? { content: [text], structuredContent: { rows: bigRows } } }) + '\\n');
  }
});
`,
      'utf8',
    );
  });

  afterAll(() => {
    fs.rmSync(TMP_DIR, { recursive: true, force: true });
  });

  it('boots Standalone Mode with zero flags and runs xron_compress / xron_decompress / xron_analyze', async () => {
    const proc = spawn('node', [DIST_MCP], { stdio: ['pipe', 'pipe', 'pipe'] });
    try {
      const sample = Array.from({ length: 20 }, (_, i) => ({
        id: i + 1,
        dept: i % 2 === 0 ? 'Sales_APAC_Enterprise' : 'Engineering_Core_Platform',
        active: true,
      }));

      const responses = await rpcCall(
        proc,
        [
          {
            jsonrpc: '2.0',
            id: 1,
            method: 'initialize',
            params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1.0' } },
          },
          { jsonrpc: '2.0', method: 'notifications/initialized' },
          { jsonrpc: '2.0', id: 2, method: 'ping' },
          { jsonrpc: '2.0', id: 3, method: 'tools/list' },
          {
            jsonrpc: '2.0',
            id: 4,
            method: 'tools/call',
            params: { name: 'xron_compress', arguments: { json_text: JSON.stringify(sample) } },
          },
          {
            jsonrpc: '2.0',
            id: 5,
            method: 'tools/call',
            params: { name: 'xron_analyze', arguments: { json_text: JSON.stringify(sample) } },
          },
          {
            jsonrpc: '2.0',
            id: 6,
            method: 'tools/call',
            params: { name: 'xron_compress', arguments: { file_path: '../package.json' } },
          },
        ],
        6,
      );

      const byId = (id: number) => responses.find((r) => r.id === id);

      expect(byId(1).result.protocolVersion).toBe('2025-06-18');
      expect(byId(2).result).toEqual({});
      expect(byId(3).result.tools.map((t: any) => t.name)).toEqual([
        'xron_compress',
        'xron_decompress',
        'xron_analyze',
      ]);
      for (const tool of byId(3).result.tools) {
        expect(tool.annotations.readOnlyHint).toBe(true);
        expect(tool.annotations.destructiveHint).toBe(false);
      }

      const xronOnly: string = byId(4).result.content[0].text;
      expect(xronOnly.startsWith('@v')).toBe(true);
      expect(JSON.parse(byId(4).result.content[1].text).used_xron).toBe(true);

      const decRes = await rpcCall(
        proc,
        [
          {
            jsonrpc: '2.0',
            id: 7,
            method: 'tools/call',
            params: { name: 'xron_decompress', arguments: { xron_text: xronOnly } },
          },
        ],
        1,
      );
      expect(JSON.parse(decRes[0].result.content[0].text)).toEqual(sample);

      const analyzeJson = JSON.parse(byId(5).result.content[0].text);
      expect(analyzeJson.inline_host_fit.fits_vscode_copilot).toBe(true);
      expect(analyzeJson.inline_host_fit.fits_antigravity_and_codex).toBe(true);

      // Path traversal blocked
      expect(byId(6).result.isError).toBe(true);
      expect(byId(6).result.content[0].text).toContain('Access denied');
    } finally {
      proc.stdin.end();
      proc.kill('SIGTERM');
    }
  });

  it('proxies --wrap mode: compresses large JSON, skips tiny {"a":1}, and skips isError', async () => {
    const proc = spawn('node', [DIST_MCP, '--wrap', 'node', MOCK_UPSTREAM], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    try {
      const responses = await rpcCall(
        proc,
        [
          { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } },
          { jsonrpc: '2.0', id: 2, method: 'tools/list' },
          { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'tiny_ack', arguments: {} } },
          { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'err_tool', arguments: {} } },
          { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'big_query', arguments: {} } },
        ],
        5,
      );

      expect(responses[1].result.tools).toHaveLength(3);
      // Tiny payload: raw JSON unchanged, NO FORMAT_HINT
      expect(responses[2].result.content[0].text).toBe('{"a":1}');
      // isError: untouched raw JSON
      expect(responses[3].result.isError).toBe(true);
      expect(responses[3].result.content[0].text.startsWith('[')).toBe(true);
      // Large payload: compressed with FORMAT_HINT, lossless, structuredContent removed
      const wrappedText: string = responses[4].result.content[0].text;
      expect(wrappedText.startsWith('[XRON lossless table:')).toBe(true);
      expect(responses[4].result.structuredContent).toBeUndefined();
      const xronBody = wrappedText.slice(wrappedText.indexOf('\n') + 1);
      const parsed = XRON.parse(xronBody, { strictValidation: true });
      expect(parsed).toHaveLength(40);
    } finally {
      proc.stdin.end();
      proc.kill('SIGTERM');
    }
  });

  it('proxy removes outputSchema from tool lists, in batches too, and nothing else', async () => {
    const proc = spawn('node', [DIST_MCP, '--wrap', 'node', MOCK_UPSTREAM], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    try {
      const [single, batch] = await rpcCall(
        proc,
        [
          { jsonrpc: '2.0', id: 1, method: 'tools/list' },
          [{ jsonrpc: '2.0', id: 2, method: 'tools/list' }],
        ],
        2,
      );
      expect(single.result.tools[0]).toEqual({ name: 'big_query', description: 'big', inputSchema: { type: 'object' } });
      expect(single.result.tools).toHaveLength(3);
      expect(batch).toEqual([
        { jsonrpc: '2.0', id: 2, result: { tools: [{ name: 'batched', inputSchema: { type: 'object' } }], nextCursor: 'n' } },
      ]);
    } finally {
      proc.stdin.end();
      proc.kill('SIGTERM');
    }
  });

  it.each([
    ['same_data', false],
    ['same_data_beside_image', false],
    ['same_text', false],
    ['other_text', true],
    ['other_data', true],
    ['extra_key', true],
    ['two_texts', true],
  ])('proxy keeps structuredContent only if the text does not hold it (%s)', async (name, kept) => {
    const proc = spawn('node', [DIST_MCP, '--wrap', 'node', MOCK_UPSTREAM], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    try {
      const [res] = await rpcCall(
        proc,
        [{ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: {} } }],
        1,
      );
      expect(res.result.content.at(-1).text.startsWith('[XRON')).toBe(true);
      expect('structuredContent' in res.result).toBe(kept);
    } finally {
      proc.stdin.end();
      proc.kill('SIGTERM');
    }
  });

  it('negotiates MCP protocolVersion 2025-11-25 in initialize', async () => {
    const proc = spawn('node', [DIST_MCP], { stdio: ['pipe', 'pipe', 'pipe'] });
    try {
      const [res] = await rpcCall(
        proc,
        [
          {
            jsonrpc: '2.0',
            id: 1,
            method: 'initialize',
            params: {
              protocolVersion: '2025-11-25',
              capabilities: {},
              clientInfo: { name: 'test', version: '1.0' },
            },
          },
        ],
        1,
      );
      expect(res.result.protocolVersion).toBe('2025-11-25');
    } finally {
      proc.stdin.end();
      proc.kill('SIGTERM');
    }
  });

  it('rejects malformed JSON, non-object JSON, and invalid UTF-8 bytes without crashing before initialize', async () => {
    const proc = spawn('node', [DIST_MCP], { stdio: ['pipe', 'pipe', 'pipe'] });
    try {
      const stderrChunks: string[] = [];
      proc.stderr!.on('data', (chunk) => stderrChunks.push(chunk.toString('utf8')));

      const responsesPromise = new Promise<any[]>((resolve, reject) => {
        const out: any[] = [];
        const rl = readline.createInterface({ input: proc.stdout!, crlfDelay: Infinity });
        const timer = setTimeout(() => {
          rl.close();
          reject(new Error(`Timed out waiting for 5 responses, got ${out.length}`));
        }, 8000);

        rl.on('line', (line) => {
          const trimmed = line.trim();
          if (!trimmed) return;
          out.push(JSON.parse(trimmed));
          if (out.length >= 5) {
            clearTimeout(timer);
            rl.close();
            resolve(out);
          }
        });
      });

      proc.stdin!.write('{not-valid-json\n');
      proc.stdin!.write('[1,2]\n');
      proc.stdin!.write('42\n');
      proc.stdin!.write(Buffer.from([0xff, 0xfe, 0x0a]));
      proc.stdin!.write(
        `${JSON.stringify({
          jsonrpc: '2.0',
          id: 99,
          method: 'initialize',
          params: {
            protocolVersion: '2025-11-25',
            capabilities: {},
            clientInfo: { name: 'test', version: '1.0' },
          },
        })}\n`,
      );

      const responses = await responsesPromise;
      expect(responses).toHaveLength(5);
      expect(responses[0]).toMatchObject({ jsonrpc: '2.0', id: null, error: { code: -32700 } });
      expect(responses[1]).toMatchObject({ jsonrpc: '2.0', id: null, error: { code: -32600 } });
      expect(responses[2]).toMatchObject({ jsonrpc: '2.0', id: null, error: { code: -32600 } });
      expect(responses[3]).toMatchObject({ jsonrpc: '2.0', id: null, error: { code: -32700 } });
      expect(responses[4]).toMatchObject({
        jsonrpc: '2.0',
        id: 99,
        result: { protocolVersion: '2025-11-25' },
      });
      expect(proc.exitCode).toBeNull();
      expect(stderrChunks.join('')).toBe('');
    } finally {
      proc.stdin.end();
      proc.kill('SIGTERM');
    }
  });

  it('passes xron-mcp doctor self-test with ok=true | PASS', () => {
    const out = execFileSync('node', [DIST_MCP, 'doctor'], { encoding: 'utf8' });
    expect(out).toContain('ok=true | PASS');
    expect(out).toContain('round_trip=true');
    expect(out).toContain('small_passthrough=true');
    expect(out).toContain('path_airlock=true');
  });
});
