import { XRON } from '../index.js';
import {
  SERVER_NAME,
  SERVER_VERSION,
  STANDALONE_TOOLS,
  compressToolContentItems,
  handleStandaloneToolCall,
  resolveWorkspaceSafePath,
} from './tools.js';
import { exitWhenWritten, readNewlineLines, startProxyServer } from './proxy.js';

const SUPPORTED_PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'] as const;

const HELP_TEXT = `${SERVER_NAME} v${SERVER_VERSION} - Zero-dependency dual-mode XRON MCP server and --wrap proxy

Usage:
  xron-mcp                                      Boot standalone MCP server (xron_compress, xron_decompress, xron_analyze)
  xron-mcp [--min-size <bytes>] --wrap <cmd>    Wrap any upstream stdio MCP server and compress JSON tool replies
  xron-mcp doctor                               Run 15-second self-test (round-trip, CRC32, small-payload, path airlock)

Options:
  --wrap <cmd> [args...]   Upstream MCP server command to wrap
  --min-size <bytes>       Minimum JSON byte length before compressing (default: 150 or XRON_MIN_COMPRESS_SIZE)
  -v, --version            Show version
  -h, --help               Show help`;

function parseMinSize(argv: string[]): number {
  const envVal = process.env.XRON_MIN_COMPRESS_SIZE;
  let minSize = envVal ? Number(envVal) : 150;
  const idx = argv.indexOf('--min-size');
  if (idx !== -1 && idx + 1 < argv.length) {
    minSize = Number(argv[idx + 1]);
  }
  if (!Number.isFinite(minSize) || minSize < 0) return 150;
  return Math.floor(minSize);
}

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

function sendJsonRpc(payload: Record<string, unknown>): void {
  process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...payload })}\n`);
}

function startStandaloneServer(): void {
  const inFlight = new Set<Promise<void>>();

  readNewlineLines(
    process.stdin,
    (line) => {
    let replyId: JsonRpcRequest['id'] = null;
    const task = (async () => {
      const trimmed = line.trim();
      if (!trimmed) return;

      let req: JsonRpcRequest;
      try {
        req = JSON.parse(trimmed) as JsonRpcRequest;
      } catch {
        sendJsonRpc({
          id: null,
          error: { code: -32700, message: 'Parse error' },
        });
        return;
      }

      if (!req || typeof req !== 'object' || Array.isArray(req)) {
        sendJsonRpc({
          id: null,
          error: { code: -32600, message: 'Invalid Request' },
        });
        return;
      }

      const { id, method, params } = req;
      replyId = id ?? null;

      // Notifications (no id) require no response
      if (id === undefined) {
        return;
      }

      if (method === 'initialize') {
        const requested =
          typeof params?.protocolVersion === 'string' ? params.protocolVersion : '2025-06-18';
        const protocolVersion = (SUPPORTED_PROTOCOLS as readonly string[]).includes(requested)
          ? requested
          : '2025-06-18';
        sendJsonRpc({
          id,
          result: {
            protocolVersion,
            capabilities: {
              tools: { listChanged: false },
            },
            serverInfo: {
              name: SERVER_NAME,
              version: SERVER_VERSION,
            },
          },
        });
        return;
      }

      if (method === 'ping') {
        sendJsonRpc({ id, result: {} });
        return;
      }

      if (method === 'tools/list') {
        sendJsonRpc({
          id,
          result: { tools: STANDALONE_TOOLS },
        });
        return;
      }

      if (method === 'tools/call') {
        const toolName = typeof params?.name === 'string' ? params.name : '';
        const toolArgs =
          params?.arguments && typeof params.arguments === 'object'
            ? (params.arguments as Record<string, unknown>)
            : {};
        const result = await handleStandaloneToolCall(toolName, toolArgs);
        sendJsonRpc({ id, result });
        return;
      }

      sendJsonRpc({
        id,
        error: { code: -32601, message: `Method not found: ${method ?? 'unknown'}` },
      });
    })().catch((err: unknown) => {
      // A reply too large or too deep to write must not end the server.
      const error = { code: -32603, message: `Internal error: ${err instanceof Error ? err.message : String(err)}` };
      try {
        sendJsonRpc({ id: replyId, error });
      } catch {
        sendJsonRpc({ id: null, error }); // the id itself cannot be written
      }
    });

    inFlight.add(task);
    void task.finally(() => inFlight.delete(task));
    },
    () => {
      void Promise.allSettled([...inFlight]).then(() => {
        exitWhenWritten(0);
      });
    },
  );
}

function main(): void {
  const argv = process.argv.slice(2);
  const wrapIdx = argv.indexOf('--wrap');
  const ownArgs = wrapIdx === -1 ? argv : argv.slice(0, wrapIdx);

  if (ownArgs.includes('--version') || ownArgs.includes('-v')) {
    console.log(SERVER_VERSION);
    return;
  }

  if (ownArgs.includes('--help') || ownArgs.includes('-h')) {
    console.log(HELP_TEXT);
    return;
  }

  if (ownArgs[0] === 'doctor' || ownArgs.includes('--doctor')) {
    const sample = Array.from({ length: 12 }, (_, i) => ({
      id: 1000 + i,
      dept: i % 2 === 0 ? 'Sales_APAC_Enterprise' : 'Engineering_Core',
      active: true,
    }));
    const encoded = XRON.stringify(sample, { level: 'auto', minCompressSize: 150 });
    const roundTripOk =
      encoded.startsWith('@v') &&
      JSON.stringify(XRON.parse(encoded, { strictValidation: true })) === JSON.stringify(sample);
    const smallPass = compressToolContentItems([{ type: 'text', text: '{"a":1}' }], 150, false)[0].text === '{"a":1}';
    let airlockOk = false;
    try {
      resolveWorkspaceSafePath('../package.json');
    } catch {
      airlockOk = true;
    }
    const ok = roundTripOk && smallPass && airlockOk;
    console.log(
      `ok=${ok} | ${ok ? 'PASS' : 'FAIL'} | ${SERVER_NAME} v${SERVER_VERSION} | round_trip=${roundTripOk} small_passthrough=${smallPass} path_airlock=${airlockOk}`,
    );
    process.exit(ok ? 0 : 1);
  }

  if (wrapIdx !== -1) {
    if (wrapIdx + 1 >= argv.length) {
      console.error('Usage: xron-mcp --wrap <command> [args...]');
      process.exit(1);
    }
    const minCompressSize = parseMinSize(ownArgs);
    const upstreamCommand = argv[wrapIdx + 1];
    const upstreamArgs = argv.slice(wrapIdx + 2);
    startProxyServer(upstreamCommand, upstreamArgs, minCompressSize);
    return;
  }

  startStandaloneServer();
}

main();
