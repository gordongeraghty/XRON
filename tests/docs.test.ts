import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { XRON } from '../src/index.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/\r\n/g, '\n');
const markdown = (dir: string): string[] =>
  fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
    const file = `${dir}/${e.name}`;
    if (e.isDirectory()) return file === 'docs/agents' ? [] : markdown(file);
    return e.name.endsWith('.md') ? [file] : [];
  });

const shippedDocs = ['README.md', ...markdown('docs'), ...markdown('skills')];
const allDocs = [
  ...shippedDocs,
  'ARCHITECTURE.md', 'FORMAT_SPEC.md', 'BENCHMARKS.md', 'CONTRIBUTING.md',
  'SECURITY.md', 'PRIVACY.md', 'examples/README.md', 'llms.txt',
];
// What package.json `files` publishes, plus package.json, which npm always adds.
const shipped = ['docs/', 'skills/', 'dist/', '.claude-plugin/', 'README.md', 'CHANGELOG.md',
  'LICENSE', 'PRIVACY.md', 'SECURITY.md', 'plugin.json', 'mcp_config.json', 'package.json'];

/** GitHub's heading anchors. */
const anchors = (text: string) =>
  [...text.replace(/^```[\s\S]*?^```/gm, '').matchAll(/^#{1,6} (.+)$/gm)].map((m) =>
    m[1].toLowerCase().replace(/[^\p{L}\p{N} _-]/gu, '').replace(/ /g, '-'));

describe('documentation', () => {
  it.each(allDocs)('%s has links and anchors that resolve', (file) => {
    const prose = read(file).replace(/^ *```[\s\S]*?^ *```/gm, '').replace(/`[^`\n]*`/g, 'code');
    const links = [...prose.matchAll(/\]\(([^)\s]+)\)|(?:href|src)="([^"]+)"/g)].map((m) => m[1] ?? m[2]);
    for (const link of links) {
      const own = link.match(/^https:\/\/github\.com\/gordongeraghty\/XRON\/blob\/master\/(.+)$/)?.[1];
      if (!own && /^[a-z]+:/.test(link)) continue;
      const [target, anchor] = (own ?? link).split('#');
      const resolved = !target ? file : own ? target : path.posix.join(path.posix.dirname(file), target);
      expect(fs.existsSync(path.join(ROOT, resolved)), `${file} -> ${link}`).toBe(true);
      if (anchor) expect(anchors(read(resolved)), `${file} -> ${link}`).toContain(anchor);
      // A relative link from a published file must point at another published file.
      if (!own && target && shippedDocs.includes(file)) {
        expect(shipped.some((s) => resolved === s || (s.endsWith('/') && resolved.startsWith(s))), `${file} -> ${link}`).toBe(true);
      }
    }
  });

  it('keeps the two llms.txt files the same', () => {
    expect(read('site/public/llms.txt')).toBe(read('llms.txt'));
  });

  it.each(allDocs)('%s has no local user path', (file) => {
    expect(read(file)).not.toMatch(/[A-Z]:[\\/]+Users[\\/]|\/(?:Users|home)\/[a-z]/i);
  });

  it.each(allDocs)('%s has XRON samples that decode in strict mode', (file) => {
    for (const [, block] of read(file).matchAll(/^ *```[a-z]*\n( *@v[123]\n[\s\S]*?)\n *```$/gm)) {
      const indent = block.length - block.trimStart().length;
      const sample = block.split('\n').map((line) => line.slice(indent)).join('\n');
      expect(() => XRON.parse(sample, { strictValidation: true }), sample).not.toThrow();
    }
  });
});
