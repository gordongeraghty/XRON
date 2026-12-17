import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');

function readJson(relPath: string): any {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relPath), 'utf8'));
}

describe('Repository & Ecosystem Manifest Contracts', () => {
  it('locks version parity across xron-mcp, server.json, plugin.json, and Claude Marketplace', () => {
    const mcpPkg = readJson('packages/mcp/package.json');
    const serverJson = readJson('server.json');
    const pluginJson = readJson('plugin.json');
    const claudePlugin = readJson('.claude-plugin/plugin.json');
    const claudeMarket = readJson('.claude-plugin/marketplace.json');

    expect(mcpPkg.dependencies).toEqual({ 'xron-format': '^0.5.0' });
    expect(serverJson.name).toBe(mcpPkg.mcpName);
    expect(serverJson.version).toBe(mcpPkg.version);
    expect(serverJson.packages[0].version).toBe(mcpPkg.version);
    expect(pluginJson.version).toBe(mcpPkg.version);
    expect(claudePlugin.version).toBe(mcpPkg.version);
    expect(claudeMarket.plugins[0].version).toBe(mcpPkg.version);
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
    expect(dockerfile).toContain('packages/mcp/dist');
    expect(dockerfile).toContain('ENTRYPOINT ["node", "dist/index.js"]');

    const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
    expect(readme).not.toContain('site-three-puce-75.vercel.app');
    expect(readme).not.toContain('v0.2.0');
  });
});
