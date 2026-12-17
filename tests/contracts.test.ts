import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');

function readJson(relPath: string): any {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relPath), 'utf8'));
}

describe('Unified Package & Ecosystem Manifest Contracts', () => {
  it('locks single-package zero-dep structure and version parity across all manifests', () => {
    const pkg = readJson('package.json');
    const serverJson = readJson('server.json');
    const pluginJson = readJson('plugin.json');
    const claudePlugin = readJson('.claude-plugin/plugin.json');
    const claudeMarket = readJson('.claude-plugin/marketplace.json');

    expect(pkg.name).toBe('xron-format');
    expect(pkg.dependencies).toEqual({});
    expect(serverJson.name).toBe(pkg.mcpName);
    expect(serverJson.version).toBe(pkg.version);
    expect(serverJson.packages[0].identifier).toBe(pkg.name);
    expect(serverJson.packages[0].version).toBe(pkg.version);
    expect(pluginJson.version).toBe(pkg.version);
    expect(claudePlugin.version).toBe(pkg.version);
    expect(claudeMarket.plugins[0].version).toBe(pkg.version);
  });

  it('unblocks search & AI crawlers and removes legacy llm.txt block', () => {
    expect(fs.existsSync(path.join(ROOT, 'llm.txt'))).toBe(false);
    expect(fs.existsSync(path.join(ROOT, 'llms.txt'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'site/public/llms.txt'))).toBe(true);

    const rootRobots = fs.readFileSync(path.join(ROOT, 'robots.txt'), 'utf8');
    const siteRobots = fs.readFileSync(path.join(ROOT, 'site/public/robots.txt'), 'utf8');
    expect(rootRobots).toContain('Allow: /');
    expect(rootRobots).not.toContain('Disallow: /');
    expect(siteRobots).toContain('Allow: /');
    expect(siteRobots).toContain('Sitemap: https://gordongeraghty.github.io/XRON/sitemap.xml');
  });

  it('verifies Dockerfile entrypoint and README hygiene', () => {
    const dockerfile = fs.readFileSync(path.join(ROOT, 'Dockerfile'), 'utf8');
    expect(dockerfile).toContain('ENTRYPOINT ["node", "dist/mcp.js"]');

    const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
    expect(readme).not.toContain('site-three-puce-75.vercel.app');
    expect(readme).not.toContain('v0.2.0');
  });
});
