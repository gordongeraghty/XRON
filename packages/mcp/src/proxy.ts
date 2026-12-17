import { spawn } from 'node:child_process';
import path from 'node:path';
import readline from 'node:readline';
import { compressToolContentItems, ContentItem } from './tools.js';

interface JsonRpcMessage {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
  result?: Record<string, unknown>;
  error?: Record<string, unknown>;
}

export function startProxyServer(
  upstreamCommand: string,
  upstreamArgs: string[],
  minCompressSize: number,
): void {
  const needsWinShell =
    process.platform === 'win32' &&
    (/\.(cmd|bat)$/i.test(upstreamCommand) ||
      /^(npx|npm|pnpm|yarn|bunx)$/i.test(path.basename(upstreamCommand)));
  const child = spawn(upstreamCommand, upstreamArgs, {
    stdio: ['pipe', 'pipe', 'inherit'],
    env: process.env,
    shell: needsWinShell,
  });

  const pendingMethods = new Map<string | number, string>();

  const writeDownstream = (msg: unknown) => {
    process.stdout.write(`${JSON.stringify(msg)}\n`);
  };

  const cleanup = (code = 0) => {
    if (!child.killed) {
      child.kill('SIGTERM');
    }
    process.exit(code);
  };

  process.on('SIGINT', () => cleanup(0));
  process.on('SIGTERM', () => cleanup(0));

  child.on('error', (err) => {
    console.error(`xron-mcp upstream spawn error: ${err.message}`);
    process.exit(1);
  });

  child.stdin.on('error', () => {
    // Ignore EPIPE when upstream exits mid-write
  });

  child.on('close', (code) => {
    process.exit(code ?? 0);
  });

  const childRl = readline.createInterface({
    input: child.stdout,
    crlfDelay: Infinity,
  });

  childRl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let msg: JsonRpcMessage;
    try {
      msg = JSON.parse(trimmed) as JsonRpcMessage;
    } catch {
      process.stdout.write(`${line}\n`);
      return;
    }

    if (!msg || typeof msg !== 'object' || Array.isArray(msg)) {
      writeDownstream(msg);
      return;
    }

    if (msg.id !== undefined && msg.id !== null && msg.method === undefined) {
      const method = pendingMethods.get(msg.id);
      if (method) {
        pendingMethods.delete(msg.id);
      }

      if (method === 'tools/call' && msg.result && Array.isArray(msg.result.content)) {
        const isError = msg.result.isError === true;
        const compressedContent = compressToolContentItems(
          msg.result.content as ContentItem[],
          minCompressSize,
          isError,
        );
        const result: Record<string, unknown> = {
          ...msg.result,
          content: compressedContent,
        };
        // Drop duplicated structuredContent when content was compressed to XRON
        const didCompress = compressedContent.some(
          (item, i) => item !== (msg.result!.content as ContentItem[])[i],
        );
        if (didCompress && 'structuredContent' in result) {
          delete result.structuredContent;
        }
        writeDownstream({ ...msg, result });
        return;
      }
    }

    writeDownstream(msg);
  });

  const stdinRl = readline.createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  });

  stdinRl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      const msg = JSON.parse(trimmed) as JsonRpcMessage;
      if (msg.id !== undefined && msg.id !== null && typeof msg.method === 'string') {
        pendingMethods.set(msg.id, msg.method);
      }
    } catch {
      // Forward raw line if unparseable
    }
    if (child.stdin.writable) {
      child.stdin.write(`${line}\n`);
    }
  });

  stdinRl.on('close', () => {
    if (child.stdin.writable) {
      child.stdin.end();
    }
    setTimeout(() => {
      if (!child.killed) {
        child.kill('SIGTERM');
      }
    }, 1500).unref();
  });
}
