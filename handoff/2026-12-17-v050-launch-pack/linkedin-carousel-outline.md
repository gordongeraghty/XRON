# 10-Slide LinkedIn PDF Carousel Blueprint (`1080x1350`, `#ff6600` Accent)

1. **Slide 1 (Cover):** *Stop Paying Frontier LLM Rates for Curly Braces.* `XRON v0.7.0` | Lossless JSON serialisation & zero-dependency MCP proxy in one package.
2. **Slide 2 (The JSON Token Tax):** Anatomy of a 500-row JSON array: repeated keys on every row, quotes, braces, repeated campaign/status strings.
3. **Slide 3 (The Hidden 8-10 KiB MCP Cliff):** Bar chart showing a `33.5 KB` (120-row BigQuery/Ads) tool reply hitting VS Code Copilot (`8.19 KB` through v1.145, `20.48 KB` from v1.146), Codex (`10.0 KB`), and Antigravity (`10.24 KB`) disk-spill ceilings vs `xron-mcp` at `4.79 KB` inline.
4. **Slide 4 (Before vs After Payload):** Side-by-side 3-row JSON snippet vs 6-line `@v3` XRON output (`@C` checksum, `@S` schema, `@X` delta columns, tab rows).
5. **Slide 5 (BPE Token-Aware Cost Modelling):** Why character compression lies about BPE tokens (`"Sales"` = 1 token vs `"$0"` = 2 tokens; `245` = 1 token vs `+1` = 2 tokens) and how v0.5.0 eliminated wasted BPE tokens on business rows.
6. **Slide 6 (Measured `o200k_base` Benchmarks by Data Shape):** Honest bar chart from `21%` (unique UUIDs) to `64.5%` (500-row employee records) to `80%` (wide categorical tables) to `0%` penalty (`auto` JSON fallback on `< 150 B` configs).
7. **Slide 7 (Zero Hallucination & Adversarial Fuzz Proof):** Algorithmic encoder (never an LLM summariser): `0 / 36,000+` randomised round-trip failures, BigInt-safe, `@C` CRC32 + `@N` cardinality guards, full bug ledger in `docs/VERIFICATION.md`.
8. **Slide 8 (Drop-In `xron-format --wrap` Proxy):** Diagram showing `Claude Code / Antigravity / Cursor / OpenCode -> npx -y xron-format@latest --wrap -> Any Existing Database or Analytics MCP`. Zero upstream code changes.
9. **Slide 9 (The Zero-Dependency Context Stack):** How `XRON` (structured JSON data) stacks cleanly alongside `Fusion Bridge` (local GPU offload & cross-family critique) and `rtk` / `fastsh` (terminal & build logs).
10. **Slide 10 (30-Second Install):** `npm i xron-format` | `npx -y xron-format@latest` | MIT licensed, zero third-party runtime dependencies, cross-OS tested.
