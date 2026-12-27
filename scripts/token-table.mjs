// Prints the token table in docs/VERIFICATION.md §7, "Token-aware decisions".
// Run from the repository root:
//   npm ci && npm run build && npm ci --prefix site && node scripts/token-table.mjs
// The tokenizer comes from site/, so the root package keeps zero runtime dependencies.
import { createRequire } from 'node:module';
import { XRON } from '../dist/index.js';

const { encode } = createRequire(new URL('../site/package.json', import.meta.url))(
  'gpt-tokenizer/encoding/o200k_base'
);

// Same rows as generateUsers(500) in tests/format/benchmarks/token-count.test.ts
const departments = ['Sales', 'Engineering', 'Marketing', 'Support', 'HR'];
const rows = Array.from({ length: 500 }, (_, i) => ({
  id: i + 1,
  name: `Employee${i + 1}`,
  email: `emp${i + 1}@company.com`,
  department: departments[i % departments.length],
  active: i % 3 !== 0,
  salary: 50000 + i * 1000,
}));

const json = JSON.stringify(rows);
const outputs = [
  ['Minified JSON', json],
  ["level: 3 (default 'chars')", XRON.stringify(rows, { level: 3 })],
  ["level: 3, costModel: 'tokens'", XRON.stringify(rows, { level: 3, costModel: 'tokens' })],
  ["level: 'auto'", XRON.stringify(rows, { level: 'auto' })],
  ['Values only, tab-separated', rows.map((r) => Object.values(r).join('\t')).join('\n')],
];

const baseline = encode(json).length;
for (const [name, text] of outputs) {
  const tokens = encode(text).length;
  const saved = ((1 - tokens / baseline) * 100).toFixed(1);
  console.log(`${name.padEnd(32)}${String(tokens).padStart(6)} tokens  ${saved.padStart(5)}% smaller`);
}

// The same rows as indented JSON, the other common baseline.
console.log(`${'Pretty JSON, for comparison'.padEnd(32)}${String(encode(JSON.stringify(rows, null, 2)).length).padStart(6)} tokens`);
