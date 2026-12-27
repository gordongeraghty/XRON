import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST_MCP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../dist/mcp.js');

const rows = JSON.stringify(
  Array.from({ length: 12 }, (_, i) => ({ id: i, name: `Campaign Number ${i}`, status: 'ACTIVE_STATUS' })),
);
const big = rows.replaceAll('"id":', '"ref":1234567890123456789,"id":');
const text = (t: string) => `{"type":"text","text":${JSON.stringify(t)}}`;
const deep = '['.repeat(100_000) + ']'.repeat(100_000);

/** Result bodies, as the upstream server writes them. */
const results: Record<string, string> = {
  spacing: '{ "content": [ {"type": "text", "text": "hi"} ], "big": 1234567890123456789 }',
  deep: `{"content":[${text('hi')}],"structuredContent":{"a":${deep}}}`,
  deep_changed: `{"content":[${text(rows)}],"structuredContent":{"a":${deep}}}`,
  text_number: `{"content":[${text(big)}]}`,
  line_number: `{"content":[${text(rows)}],"structuredContent":{"id":1234567890123456789}}`,
  tools_in_call: `{"content":[${text('hi')}],"tools":[{"name":"x","outputSchema":{"keep":"me"}}]}`,
  plain: `{"content":[${text(rows)}]}`,
};

// A tool list that would be changed, beside a number that would be rounded
const batch =
  '[{"jsonrpc":"2.0","id":1,"result":{"tools":[{"name":"x","outputSchema":{}}]}},' +
  '{"jsonrpc":"2.0","id":2,"result":{"content":[],"id":1234567890123456789}}]';

describe('--wrap leaves a reply it does not change exactly as it was', () => {
  let dir: string;
  let upstream: string;

  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xron-replies-'));
    upstream = path.join(dir, 'upstream.mjs');
    fs.writeFileSync(path.join(dir, 'results.json'), JSON.stringify(results));
    fs.writeFileSync(
      upstream,
      `import fs from 'node:fs';
import readline from 'node:readline';
const results = JSON.parse(fs.readFileSync(new URL('./results.json', import.meta.url), 'utf8'));
readline.createInterface({ input: process.stdin }).on('line', line => {
  const req = JSON.parse(line);
  if (Array.isArray(req)) return process.stdout.write(${JSON.stringify(batch + '\n')});
  process.stdout.write('{"jsonrpc":"2.0","id":' + req.id + ',"result":' + results[req.params.name] + '}\\n');
});
`,
    );
  });

  afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  /** The line the proxy writes for one tools/call, and the line the server wrote. */
  function call(name: string) {
    const sent = `{"jsonrpc":"2.0","id":1,"result":${results[name]}}`;
    return new Promise<{ sent: string; got: string }>(resolve => {
      const proc = spawn('node', [DIST_MCP, '--wrap', 'node', upstream]);
      let got = '';
      proc.stdout.setEncoding('utf8').on('data', d => (got += d));
      proc.on('close', () => resolve({ sent, got: got.replace(/\n$/, '') }));
      proc.stdin.end(`{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"${name}"}}\n`);
    });
  }

  it.each(['spacing', 'deep', 'deep_changed', 'text_number', 'line_number', 'tools_in_call'])('%s', async name => {
    const { sent, got } = await call(name);
    expect(got === sent, got.slice(0, 200)).toBe(true);
  });

  it('a batch that holds a number it would round', async () => {
    const got = await new Promise<string>(resolve => {
      const proc = spawn('node', [DIST_MCP, '--wrap', 'node', upstream]);
      let out = '';
      proc.stdout.setEncoding('utf8').on('data', d => (out += d));
      proc.on('close', () => resolve(out));
      proc.stdin.end('[{"jsonrpc":"2.0","id":1,"method":"tools/list"}]\n');
    });
    expect(got).toBe(`${batch}\n`);
  });

  it('still compresses a reply without such things', async () => {
    const { got } = await call('plain');
    expect(JSON.parse(got).result.content[0].text.startsWith('[XRON')).toBe(true);
  });
});
