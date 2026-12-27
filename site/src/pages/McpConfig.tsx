import { useMemo, useState } from 'react'

type HostId = 'antigravity' | 'claude-code' | 'cursor' | 'vscode' | 'windsurf' | 'codex' | 'opencode'
type ModeId = 'standalone' | 'wrap'
type UpstreamPreset = 'bigquery' | 'everything' | 'filesystem' | 'custom'

const HOST_LABELS: Record<HostId, string> = {
  antigravity: 'Antigravity',
  'claude-code': 'Claude Code',
  cursor: 'Cursor',
  vscode: 'VS Code',
  windsurf: 'Windsurf',
  codex: 'Codex CLI',
  opencode: 'OpenCode',
}

const HOST_PATHS: Record<HostId, string> = {
  antigravity: '~/.gemini/config/mcp_config.json (workspace: .agents/mcp_config.json)',
  'claude-code': '.mcp.json (or claude mcp add)',
  cursor: '~/.cursor/mcp.json (project: .cursor/mcp.json)',
  vscode: '.mcp.json (workspace) or ~/.copilot/mcp-config.json',
  windsurf: '~/.config/devin/mcp_config.json (Windows: %APPDATA%\\devin\\mcp_config.json)',
  codex: '~/.codex/config.toml (project: .codex/config.toml)',
  opencode: 'opencode.jsonc or ~/.config/opencode/opencode.jsonc (V2)',
}

const UPSTREAM_PRESETS: Record<UpstreamPreset, { label: string; cmd: string[] }> = {
  bigquery: { label: 'BigQuery MCP', cmd: ['npx', '-y', '@ergut/mcp-bigquery-server', '--project-id', 'your-project-id'] },
  everything: { label: 'Everything (demo)', cmd: ['npx', '-y', '@modelcontextprotocol/server-everything'] },
  filesystem: { label: 'Filesystem MCP', cmd: ['npx', '-y', '@modelcontextprotocol/server-filesystem', './data'] },
  custom: { label: 'Custom stdio server', cmd: ['node', './my-mcp-server.js'] },
}

export default function McpConfig() {
  const [host, setHost] = useState<HostId>('antigravity')
  const [mode, setMode] = useState<ModeId>('wrap')
  const [preset, setPreset] = useState<UpstreamPreset>('bigquery')
  const [minSize, setMinSize] = useState(150)
  const [copiedConfig, setCopiedConfig] = useState(false)
  const [copiedDoctor, setCopiedDoctor] = useState(false)

  const serverName = mode === 'standalone' ? 'xron' : `${preset}-compressed`

  const mcpArgs = useMemo(() => {
    const base = ['-y', 'xron-format@latest']
    if (mode === 'standalone') return base
    const extraMin = minSize !== 150 ? ['--min-size', String(minSize)] : []
    return [...base, ...extraMin, '--wrap', ...UPSTREAM_PRESETS[preset].cmd]
  }, [mode, preset, minSize])

  const snippet = useMemo(() => {
    if (host === 'codex') {
      const quoted = mcpArgs.map(a => JSON.stringify(a)).join(', ')
      return `[mcp_servers.${serverName}]\ncommand = "npx"\nargs = [${quoted}]`
    }
    if (host === 'opencode') {
      return JSON.stringify(
        {
          $schema: 'https://opencode.ai/config.json',
          mcp: {
            servers: {
              [serverName]: {
                type: 'local',
                command: ['npx', ...mcpArgs],
              },
            },
          },
        },
        null,
        2,
      )
    }
    if (host === 'claude-code') {
      const cli = `claude mcp add ${serverName} -- npx ${mcpArgs.join(' ')}`
      const json = JSON.stringify(
        { mcpServers: { [serverName]: { command: 'npx', args: mcpArgs } } },
        null,
        2,
      )
      return `# CLI command:\n${cli}\n\n# Or .mcp.json:\n${json}`
    }
    return JSON.stringify(
      {
        mcpServers: {
          [serverName]: {
            ...(host === 'vscode' ? { type: 'stdio' } : {}),
            command: 'npx',
            args: mcpArgs,
          },
        },
      },
      null,
      2,
    )
  }, [host, serverName, mcpArgs])

  const copyText = (text: string, setter: (v: boolean) => void) => {
    navigator.clipboard.writeText(text).then(() => {
      setter(true)
      setTimeout(() => setter(false), 1600)
    })
  }

  return (
    <main className="max-w-screen-xl mx-auto px-4 py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-1">
          MCP Config Builder
        </h1>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Generate a zero-dependency <code className="font-mono text-[#ff6600]">xron-format</code> MCP config for Standalone tools or <code className="font-mono text-[#ff6600]">--wrap</code> proxy mode to stay underneath 8-10 KiB IDE inline limits.
        </p>
      </div>

      {/* Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Host picker */}
        <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 space-y-3">
          <div className="text-xs font-semibold uppercase tracking-widest text-gray-500 dark:text-gray-400">
            1. MCP Host
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(HOST_LABELS) as HostId[]).map(h => (
              <button
                key={h}
                onClick={() => setHost(h)}
                aria-pressed={host === h}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                  host === h
                    ? 'bg-[#ff6600] border-[#ff6600] text-white'
                    : 'border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:border-[#ff6600]'
                }`}
              >
                {HOST_LABELS[h]}
              </button>
            ))}
          </div>
          <p className="text-xs text-gray-500 dark:text-gray-400 font-mono">
            File: {HOST_PATHS[host]}
          </p>
        </div>

        {/* Mode picker */}
        <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 space-y-3">
          <div className="text-xs font-semibold uppercase tracking-widest text-gray-500 dark:text-gray-400">
            2. Server Mode
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => setMode('wrap')}
              aria-pressed={mode === 'wrap'}
              className={`px-3 py-2 rounded-lg text-xs font-semibold border text-left transition-colors ${
                mode === 'wrap'
                  ? 'bg-[#ff6600]/15 border-[#ff6600] text-[#ff6600]'
                  : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300'
              }`}
            >
              <div>--wrap Proxy</div>
              <div className="font-normal text-[11px] opacity-80">Compress upstream replies</div>
            </button>
            <button
              onClick={() => setMode('standalone')}
              aria-pressed={mode === 'standalone'}
              className={`px-3 py-2 rounded-lg text-xs font-semibold border text-left transition-colors ${
                mode === 'standalone'
                  ? 'bg-[#ff6600]/15 border-[#ff6600] text-[#ff6600]'
                  : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300'
              }`}
            >
              <div>Standalone</div>
              <div className="font-normal text-[11px] opacity-80">3 read-only XRON tools</div>
            </button>
          </div>
          {mode === 'wrap' && (
            <div className="flex items-center gap-2 pt-1">
              <label htmlFor="min-size-input" className="text-xs text-gray-500 dark:text-gray-400">
                minCompressSize (bytes):
              </label>
              <input
                id="min-size-input"
                type="number"
                min={0}
                max={65536}
                value={minSize}
                onChange={e => setMinSize(Math.max(0, Number(e.target.value) || 0))}
                className="w-24 px-2 py-1 rounded border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 text-xs font-mono"
              />
            </div>
          )}
        </div>

        {/* Upstream preset */}
        <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 space-y-3">
          <div className="text-xs font-semibold uppercase tracking-widest text-gray-500 dark:text-gray-400">
            3. Upstream Server {mode === 'standalone' ? '(Unused in Standalone)' : ''}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(UPSTREAM_PRESETS) as UpstreamPreset[]).map(p => (
              <button
                key={p}
                disabled={mode === 'standalone'}
                onClick={() => setPreset(p)}
                aria-pressed={preset === p}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors disabled:opacity-40 ${
                  preset === p && mode === 'wrap'
                    ? 'bg-gray-900 dark:bg-white text-white dark:text-gray-900 border-transparent'
                    : 'border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300'
                }`}
              >
                {UPSTREAM_PRESETS[p].label}
              </button>
            ))}
          </div>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Skips <code className="font-mono">isError: true</code> and payloads below {minSize} B automatically.
            {mode === 'wrap' && preset === 'filesystem' &&
              ' Note: this server declares output schemas, so clients that check them reject compressed replies. Use Standalone mode with file_path for it.'}
          </p>
        </div>
      </div>

      {/* Generated Snippet */}
      <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-widest text-gray-500 dark:text-gray-400">
            Generated Configuration ({HOST_LABELS[host]})
          </span>
          <button
            onClick={() => copyText(snippet, setCopiedConfig)}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#ff6600] text-white hover:bg-[#e05800] transition-colors"
          >
            {copiedConfig ? 'Copied!' : 'Copy Config'}
          </button>
        </div>
        <pre className="p-4 text-xs font-mono overflow-x-auto bg-gray-50 dark:bg-gray-950 text-gray-800 dark:text-gray-200 leading-relaxed">
          {snippet}
        </pre>
      </div>

      {/* Doctor self-test card */}
      <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/20 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="text-sm font-semibold text-emerald-900 dark:text-emerald-200">
            15-Second Self-Test (doctor)
          </div>
          <p className="text-xs text-emerald-700 dark:text-emerald-300">
            Verifies lossless round-trip, CRC32 strict validation, small-payload pass-through, and workspace path airlock.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <code className="px-3 py-1.5 rounded-lg bg-white dark:bg-gray-900 border border-emerald-200 dark:border-emerald-800 text-xs font-mono text-gray-800 dark:text-gray-200">
            npx -y xron-format@latest doctor
          </code>
          <button
            onClick={() => copyText('npx -y xron-format@latest doctor', setCopiedDoctor)}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-emerald-600 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white transition-colors"
          >
            {copiedDoctor ? 'Copied!' : 'Copy'}
          </button>
        </div>
      </div>
    </main>
  )
}
