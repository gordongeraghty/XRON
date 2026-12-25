import { spawn } from 'node:child_process';
import path from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { compressToolContentItems, ContentItem } from './tools.js';

interface JsonRpcMessage {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
  result?: Record<string, unknown>;
  error?: Record<string, unknown>;
}

export function readNewlineLines(
  stream: NodeJS.ReadableStream,
  onLine: (line: string) => void,
  onClose?: () => void,
): void {
  const decoder = new StringDecoder('utf8');
  let buffer = '';
  let closed = false;

  const stripTrailingCr = (line: string) => (line.endsWith('\r') ? line.slice(0, -1) : line);

  const finish = () => {
    if (closed) return;
    closed = true;
    buffer += decoder.end();
    if (buffer.length > 0) {
      const last = stripTrailingCr(buffer);
      buffer = '';
      onLine(last);
    }
    onClose?.();
  };

  stream.on('data', (chunk: Buffer | string) => {
    const piece = typeof chunk === 'string' ? chunk : decoder.write(chunk);
    if (!piece) return;

    // Scan only the incoming piece so V8 does not flatten the accumulated
    // ConsString buffer on every chunk (which stays O(N^2) even with indexOf(nl, prevLen)).
    let idx = piece.indexOf('\n');
    if (idx === -1) {
      buffer += piece;
      return;
    }

    const firstLine = stripTrailingCr(buffer + piece.slice(0, idx));
    buffer = '';
    onLine(firstLine);

    let start = idx + 1;
    idx = piece.indexOf('\n', start);
    while (idx !== -1) {
      onLine(stripTrailingCr(piece.slice(start, idx)));
      start = idx + 1;
      idx = piece.indexOf('\n', start);
    }
    if (start < piece.length) {
      buffer = piece.slice(start);
    }
  });

  stream.on('end', finish);
  stream.on('close', finish);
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

  readNewlineLines(child.stdout, (line) => {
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

  readNewlineLines(
    process.stdin,
    (line) => {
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
    },
    () => {
      if (child.stdin.writable) {
        child.stdin.end();
      }
      setTimeout(() => {
        if (!child.killed) {
          child.kill('SIGTERM');
        }
      }, 1500).unref();
    },
  );
}
