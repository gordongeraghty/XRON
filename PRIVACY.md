# Privacy Policy

`xron-format` is a **local-only, zero-dependency** library, CLI (`xron`), and MCP server (`xron-mcp`).

## Data Processing

- **No network calls or telemetry**: The `xron-format` runtime (`src/`) contains zero runtime dependencies (`"dependencies": {}`), no analytics, no telemetry, and no outbound network requests.
- **In-memory and local processing**: Compression, decompression, and analysis run strictly inside your local process or on files you explicitly pass. When `-o` replaces a file, the CLI keeps the old content beside it as `<file>.bak`.
- **Optional peer dependencies**: `@langchain/core`, `gpt-tokenizer`, and `tiktoken` are optional peer dependencies and are not installed unless you add them yourself.

## MCP Server (`xron-mcp`)

- **Workspace-scoped file access**: Standalone tools `xron_compress` and `xron_analyze` resolve `file_path` strictly within the current working directory (`process.cwd()`). Parent-directory traversal and symlinks escaping the workspace are denied.
- **Sensitive file blocking**: `xron-mcp` refuses to read files (or symlink targets) whose basename matches `.env`, `.env.*`, `*.pem`, `*.key`, `id_rsa*`, `id_ed25519*`, or `.npmrc` (case-insensitive). The name on disk is checked, so another Windows spelling of the same file is refused too. The check is by name only: a copy of such a file, or a hard link to it, under another name is not recognised.
- **Errors do not quote files**: if a file is not valid JSON, the error says so without showing its text.
- **Input size limit**: Standalone tool inputs (`json_text`, `file_path`, and `xron_text`) are capped at 10 MB (UTF-8 bytes).
- **Proxy mode (`--wrap`)**: `xron-mcp --wrap <cmd>` spawns only the upstream MCP command you specify and forwards stdio JSON-RPC messages between your MCP client and that process. XRON itself sends nothing over the network. The server you wrap receives the same environment variables and may send data itself, so check its own policy.

## Contact

For privacy questions, open an issue at https://github.com/gordongeraghty/XRON/issues. For security vulnerabilities, report privately via the GitHub Security tab as described in [SECURITY.md](SECURITY.md).
