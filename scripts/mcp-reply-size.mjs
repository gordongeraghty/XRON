// Measures what --wrap does to one 120-row tool reply (the playground's `mcp-ads-120` rows).
// Run from the repository root with Node 24:
//   npm ci && npm run build && npm ci --prefix site && node scripts/mcp-reply-size.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { PRESETS } from '../site/src/data/presets.ts';
import { XRON } from '../dist/index.js';

const rows = PRESETS.find((p) => p.id === 'mcp-ads-120').data();
const pretty = JSON.stringify(rows, null, 2);

// Started with "serve", this file is the upstream MCP server: it answers one call with pretty JSON.
if (process.argv[2] === 'serve') {
  process.stdin.once('data', () => {
    const result = { content: [{ type: 'text', text: pretty }] };
    process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, result })}\n`);
  });
} else {
  const { encode } = createRequire(new URL('../site/package.json', import.meta.url))(
    'gpt-tokenizer/encoding/o200k_base'
  );
  const proxy = fileURLToPath(new URL('../dist/mcp.js', import.meta.url));
  const request = { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'report' } };
  const { stdout } = spawnSync(
    process.execPath,
    [proxy, '--wrap', process.execPath, fileURLToPath(import.meta.url), 'serve'],
    { input: `${JSON.stringify(request)}\n`, encoding: 'utf8' }
  );
  const reply = JSON.parse(stdout).result.content[0].text;
  const body = reply.slice(reply.indexOf('\n') + 1); // drop the hint line
  assert.deepEqual(XRON.parse(body, { strictValidation: true }), rows);

  const size = (text) => [Buffer.byteLength(text), encode(text).length];
  const sent = size(reply);
  const show = (name, [bytes, tokens]) =>
    console.log(`${name.padEnd(28)}${String(bytes).padStart(7)} B${String(tokens).padStart(8)} tokens`);
  show('--wrap reply (with hint)', sent);
  for (const [name, text] of [['pretty JSON', pretty], ['minified JSON', JSON.stringify(rows)]]) {
    const [bytes, tokens] = size(text);
    show(name, [bytes, tokens]);
    const less = (a, b) => ((1 - a / b) * 100).toFixed(1);
    console.log(`  reply is ${less(sent[0], bytes)}% fewer bytes, ${less(sent[1], tokens)}% fewer tokens`);
  }
  console.log('\nFirst lines of the reply:');
  console.log(reply.split('\n').slice(0, 14).join('\n'));
}
