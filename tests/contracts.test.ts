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
    // npm applies `files` in order, so the exclusion only works after "docs".
    expect(pkg.files.indexOf('!docs/agents')).toBeGreaterThan(pkg.files.indexOf('docs'));
    expect(serverJson.name).toBe(pkg.mcpName);
    expect(serverJson.version).toBe(pkg.version);
    // The MCP Registry rejects a longer description, after npm has already published.
    expect(serverJson.description.length).toBeLessThanOrEqual(100);
    expect(serverJson.packages[0].identifier).toBe(pkg.name);
    expect(serverJson.packages[0].version).toBe(pkg.version);
    expect(pluginJson.version).toBe(pkg.version);
    expect(claudePlugin.version).toBe(pkg.version);
    expect(claudeMarket.plugins[0].version).toBe(pkg.version);
  });

  it('keeps root robots open, blocks indexing on site/, and removes legacy llm.txt', () => {
    expect(fs.existsSync(path.join(ROOT, 'llm.txt'))).toBe(false);
    expect(fs.existsSync(path.join(ROOT, 'llms.txt'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'site/public/llms.txt'))).toBe(true);

    const rootRobots = fs.readFileSync(path.join(ROOT, 'robots.txt'), 'utf8');
    const siteRobots = fs
      .readFileSync(path.join(ROOT, 'site/public/robots.txt'), 'utf8')
      .replace(/\r\n/g, '\n');
    expect(rootRobots).toContain('Allow: /');
    expect(rootRobots).not.toContain('Disallow: /');
    expect(siteRobots).toContain('Disallow: /');
    expect(siteRobots).not.toContain('Allow: /');
    expect(siteRobots).not.toContain('Sitemap:');
    for (const bot of [
      '*',
      'GPTBot',
      'ChatGPT-User',
      'OAI-SearchBot',
      'anthropic-ai',
      'ClaudeBot',
      'Claude-Web',
      'Claude-SearchBot',
      'PerplexityBot',
      'Google-Extended',
      'CCBot',
      'Bytespider',
      'Amazonbot',
      'Applebot-Extended',
      'cohere-ai',
      'Diffbot',
      'meta-externalagent',
    ]) {
      expect(siteRobots).toContain(`User-agent: ${bot}\nDisallow: /`);
    }

    const siteVercel = readJson('site/vercel.json');
    expect(siteVercel.headers).toEqual([
      {
        source: '/(.*)',
        headers: [
          {
            key: 'X-Robots-Tag',
            value: 'noindex, nofollow, noarchive, nosnippet, noimageindex, noai, noimageai',
          },
        ],
      },
    ]);
  });

  it('verifies Dockerfile entrypoint and README hygiene', () => {
    const dockerfile = fs.readFileSync(path.join(ROOT, 'Dockerfile'), 'utf8');
    expect(dockerfile).toContain('ENTRYPOINT ["node", "dist/mcp.js"]');
    // `npm run build` runs `tsc -p tsconfig.dts.json`, so the build stage must copy it.
    expect(dockerfile).toMatch(/^COPY .*\btsconfig\.dts\.json\b/m);

    const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
    expect(readme).not.toContain('site-three-puce-75.vercel.app');
    expect(readme).not.toContain('v0.2.0');
  });

  // Every current-version claim in these files must match package.json. Historical
  // mentions (CHANGELOG, BENCHMARKS, VERIFICATION) are deliberately not listed.
  it.each<[string, RegExp]>([
    ['README.md', /`xron-format` v(\d+\.\d+\.\d+)/g],
    ['llms.txt', /xron-format@(\d+\.\d+\.\d+)/g],
    ['site/public/llms.txt', /xron-format@(\d+\.\d+\.\d+)/g],
    ['site/src/components/Header.tsx', /\bv(\d+\.\d+\.\d+)/g],
    ['site/src/pages/Spec.tsx', /xron-format v(\d+\.\d+\.\d+)/g],
    ['site/index.html', /(?:XRON v|"softwareVersion": ")(\d+\.\d+\.\d+)/g],
    // Also re-render og-social-1280x640.png from this SVG.
    ['site/public/og-social-1280x640.svg', /XRON v(\d+\.\d+\.\d+)/g],
    ['docs/assets/architecture-dark.svg', /XRON v(\d+\.\d+\.\d+)/g],
    ['docs/assets/architecture-light.svg', /XRON v(\d+\.\d+\.\d+)/g],
    ['src/cli/index.ts', /'(\d+\.\d+\.\d+)'/g],
  ])('keeps version claims in %s in step with package.json', (relPath, pattern) => {
    const { version } = readJson('package.json');
    const text = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
    const claims = [...text.matchAll(pattern)].map((m) => m[1]);
    expect(claims.length).toBeGreaterThan(0);
    expect(claims).toEqual(claims.map(() => version));
  });
});
