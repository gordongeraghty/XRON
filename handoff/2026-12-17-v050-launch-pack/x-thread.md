# X / Twitter 4-Post Launch Thread

- **Post 1:** JSON was built for parsers, not per-token billing or 8-10 KB MCP inline cutoffs. A 120-row analytics MCP reply is 33.5 KB (11,744 tokens) and gets cut or spilled to disk in VS Code Copilot, Codex, and Antigravity. `npx -y xron-format@latest --wrap` shrinks it losslessly to 4.79 KB (3,797 tokens) inline in 1 turn. *(Attach playground GIF or side-by-side comparison PNG)*
- **Post 2:** One lesson from benchmarking with real `o200k_base` BPE tables: character compression can quietly *increase* LLM tokens. `"Sales"` is 1 token, `"$0"` is 2. `"245"` is 1 token, `"+1"` is 2. Since v0.5.0, XRON uses a zero-dep BPE token estimate in `auto` mode to skip swaps that would likely cost more (and returns raw JSON when its estimate is lower).
- **Post 3:** Compression numbers mean nothing if data corrupts silently. 0.4.0 fixed 33 round-trip bugs, 12 of them found by three rounds of independent fuzzing. Every failure rate is logged in `docs/VERIFICATION.md`.
- **Post 4:** Zero third-party runtime dependencies in one unified package: `xron-format@0.7.0` (library + CLI + MCP server/proxy + LangChain/LlamaIndex/Vercel adapters, MIT). Works with Claude Code, Antigravity, Cursor, VS Code, and OpenCode.
  Repo: `https://github.com/gordongeraghty/XRON`
  Playground: `https://gordongeraghty.github.io/XRON/`
