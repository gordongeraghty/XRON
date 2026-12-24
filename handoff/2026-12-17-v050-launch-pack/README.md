# XRON v0.7.0 Launch Pack (Manual Submission Only)

> **Important:** Never use browser automation to post on LinkedIn, Hacker News, Reddit, or X. Submit manually from personal browser sessions after `v0.7.0` is live on npm + Official MCP Registry.

> **Before posting:** the drafts name `v0.7.0`. Run `npm view xron-format version` first. If npm serves an older version, wait: the `npx` commands in the posts would not work. If it serves a newer one, update the drafts.

## Rollout Order
1. Verify `publish.yml` (`xron-format@0.7.0` + `io.github.gordongeraghty/xron`) and `deploy-pages.yml` (`https://gordongeraghty.github.io/XRON/`) are green.
2. Optionally deprecate legacy `xron-cli` and `xron-mcp` on npm in favour of unified `xron-format`.
3. Sync `gordongeraghty/XRON` on Glama (`https://glama.ai/mcp/servers`), enable Auto-Release, and run `xron_analyze` once in **Try in Browser** to lock in Tier-A TDQS.
4. Upload `docs/assets/xron-logo.jpg` / `site/public/og-social-1280x640.svg` as the GitHub social preview.
5. Open PR to `punkpeye/awesome-mcp-servers` citing the live Glama listing URL.
6. Publish social posts manually in order: LinkedIn (`linkedin-post.md`), Show HN (`show-hn.md`), staggered Reddit (`reddit-posts.md`, spaced 2-3 days apart), and X thread (`x-thread.md`).
