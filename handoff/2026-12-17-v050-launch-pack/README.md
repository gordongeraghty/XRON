# XRON v0.5.0 / xron-mcp v0.3.0 Launch Pack (Manual Submission Only)

> **Important:** Never use browser automation to post on LinkedIn, Hacker News, Reddit, or X. Submit manually from personal browser sessions after `v0.5.0` is pushed and published to npm + Official MCP Registry.

## Rollout Order
1. Push `feat/v0.5.0-quality-mcp-and-launch` -> merge PR to `master` -> tag `v0.5.0` (triggers `publish.yml` OIDC npm provenance + `mcp-publisher` Official MCP Registry).
2. Sync `gordongeraghty/XRON` on Glama (`https://glama.ai/mcp/servers`), enable Auto-Release, and run `xron_analyze` once in **Try in Browser** to lock in Tier-A TDQS.
3. Update GitHub repository `About` URL to `https://gordongeraghty.github.io/XRON/`, upload `site/public/og-social-1280x640.svg` (or PNG export), and set topics.
4. Open PR to `punkpeye/awesome-mcp-servers` citing the live Glama listing URL.
5. Publish social posts manually in order: LinkedIn (`linkedin-post.md`), Show HN (`show-hn.md`), staggered Reddit (`reddit-posts.md`, spaced 2-3 days apart), and X thread (`x-thread.md`).
