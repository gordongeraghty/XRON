# X / Twitter 4-Post Launch Thread

- **Post 1:** JSON was built for parsers, not per-token billing or 8-10 KB MCP inline cutoffs. A 120-row analytics MCP reply is 33.5 KB (11,744 tokens) and gets cut or spilled to disk in VS Code Copilot, Codex, and Antigravity. `npx -y xron-format@latest --wrap` shrinks it losslessly to 4.79 KB (3,797 tokens) inline in 1 turn. *(Attach playground GIF or side-by-side comparison PNG)*
- **Post 2:** One lesson from benchmarking with real `o200k_base` BPE tables: character compression can quietly *increase* LLM tokens. `"Sales"` is 1 token, `"$0"` is 2. `"245"` is 1 token, `"+1"` is 2. XRON v0.5.0 uses a zero-dep BPE token cost model so `auto` mode never makes a net-negative swap (and returns raw JSON on tiny configs).
- **Post 3:** Compression numbers mean nothing if data corrupts silently. In 0.4.0-0.5.0 we ran three rounds of independent property fuzzing (36,000+ adversarial payloads: UTC offsets, colon keys, base-62 overflow, BigInts), fixed 33 bugs, and logged the results in `docs/VERIFICATION.md`. Current failure rate: 0.
- **Post 4:** Zero third-party runtime dependencies in one unified package: `xron-format@0.7.0` (library + CLI + MCP server/proxy + LangChain/LlamaIndex/Vercel adapters, MIT). Works with Claude Code, Antigravity, Cursor, VS Code, and OpenCode.
  Repo: `https://github.com/gordongeraghty/XRON`
  Playground: `https://gordongeraghty.github.io/XRON/`
