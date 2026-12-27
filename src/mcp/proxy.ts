import { spawn } from 'node:child_process';
import path from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { isDeepStrictEqual } from 'node:util';
import { compressToolContentItems, ContentItem } from './tools.js';
import { holdsInexactNumber } from '../utils/json-numbers.js';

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

/**
 * Exit when everything written to stdout has gone. On macOS and Linux a pipe is
 * written later, and process.exit would cut off a large reply.
 */
export function exitWhenWritten(code: number): void {
  process.stdout.once('error', () => process.exit(code)); // nobody is reading
  process.stdout.write('', () => process.exit(code));
}

/**
 * The line to give `cmd.exe /e:ON /v:OFF /d /s /c` so that a .cmd or .bat file
 * receives the arguments as they are. Node's `shell: true` joins them unquoted.
 * The quoting is the one Rust's standard library uses for batch files:
 * each argument in quotes, inner quotes and the backslashes before a quote
 * doubled, and "%" written so that no %VAR% is expanded (this needs /e:ON).
 */
export function windowsCommandLine(command: string, args: string[]): string {
  // Neither character can be quoted here, and no file name holds a quote.
  if (/["%]/.test(command)) {
    throw new Error('cmd.exe cannot run a command name that contains a quote or "%"');
  }
  const quoted = args.map((arg) => {
    if (/[\r\n]/.test(arg)) {
      throw new Error('cmd.exe cannot pass an argument that contains a line break');
    }
    // The 0.7.1 guide said to add an outer pair of quotes. Drop that pair.
    const bare = /^"[^"]*"$/.test(arg) ? arg.slice(1, -1) : arg;
    const escaped = bare
      .replace(/(\\*)("|$)/g, (_match, slashes: string, quote: string) => slashes + slashes + (quote ? '""' : ''))
      .replace(/%/g, '%%cd:~,%');
    return `"${escaped}"`;
  });
  // A quoted bare name breaks %~dp0 inside the batch file (npx.cmd uses it).
  const name = /^[\w.:\\/-]+$/.test(command) ? command : `"${command}"`;
  // /s makes cmd.exe remove this outer pair and nothing else.
  return `"${[name, ...quoted].join(' ')}"`;
}

/**
 * Tool lists without `outputSchema`, in one reply or in a batch of them.
 * True when one was removed. A tools/call reply, which has `content`, is left.
 */
function removeOutputSchemas(msg: unknown): boolean {
  let removed = false;
  for (const reply of Array.isArray(msg) ? msg : [msg]) {
    const tools: unknown = reply?.result?.tools;
    if (!Array.isArray(tools) || Array.isArray(reply.result.content)) continue;
    for (const tool of tools) {
      if (tool && typeof tool === 'object' && 'outputSchema' in tool) {
        delete tool.outputSchema;
        removed = true;
      }
    }
  }
  return removed;
}

/** True when the one compressed text item carries the same data as `structured`. */
function textHolds(original: ContentItem[], compressed: ContentItem[], structured: unknown): boolean {
  const changed = original.filter((item, i) => compressed[i] !== item);
  if (changed.length !== 1) return false;
  // It was compressed, so it is valid JSON.
  const data: unknown = JSON.parse(changed[0].text!.trim());
  if (isDeepStrictEqual(data, structured)) return true;
  if (!structured || typeof structured !== 'object' || Array.isArray(structured)) return false;
  const values = Object.values(structured);
  // server-filesystem repeats the text itself: { content: '<the text>' }
  return values.length === 1 && (values[0] === changed[0].text || isDeepStrictEqual(data, values[0]));
}

export function startProxyServer(
  upstreamCommand: string,
  upstreamArgs: string[],
  minCompressSize: number,
): void {
  const bareTool = /^(npx|npm|pnpm|yarn|bunx)(\.(cmd|bat))?$/i;
  const needsWinShell =
    process.platform === 'win32' &&
    (/\.(cmd|bat)$/i.test(upstreamCommand) || bareTool.test(path.basename(upstreamCommand)));
  // cmd.exe looks in the current folder first: a project's own npx.cmd must not run.
  const env =
    needsWinShell && bareTool.test(upstreamCommand)
      ? { ...process.env, NoDefaultCurrentDirectoryInExePath: '1' }
      : process.env;
  let file = upstreamCommand;
  let args = upstreamArgs;
  if (needsWinShell) {
    // Tools such as npx are batch files, which only cmd.exe can run.
    try {
      args = ['/e:ON', '/v:OFF', '/d', '/s', '/c', windowsCommandLine(upstreamCommand, upstreamArgs)];
    } catch (err) {
      console.error(`xron-mcp upstream spawn error: ${(err as Error).message}`);
      process.exit(1);
    }
    file = process.env.ComSpec || 'cmd.exe';
  }
  const child = spawn(file, args, {
    stdio: ['pipe', 'pipe', 'inherit'],
    env,
    windowsVerbatimArguments: needsWinShell,
  });

  const pendingMethods = new Map<string | number, string>();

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
    exitWhenWritten(code ?? 0);
  });

  /** Changes one reply from the server in place. False when nothing changed. */
  const rewrite = (msg: JsonRpcMessage, line: string): boolean => {
    // Writing a message again would round a number that JavaScript cannot keep.
    if (Array.isArray(msg) && holdsInexactNumber(line)) return false;
    const changed = removeOutputSchemas(msg);
    if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return changed;
    if (msg.id === undefined || msg.id === null || msg.method !== undefined) return changed;

    const method = pendingMethods.get(msg.id);
    if (method) {
      pendingMethods.delete(msg.id);
    }

    const content = msg.result?.content;
    if (method !== 'tools/call' || !Array.isArray(content) || holdsInexactNumber(line)) return changed;

    const result = msg.result!;
    const compressedContent = compressToolContentItems(
      content as ContentItem[],
      minCompressSize,
      result.isError === true,
    );
    if (compressedContent.every((item, i) => item === content[i])) return changed;
    result.content = compressedContent;
    // Drop duplicated structuredContent when content was compressed to XRON
    if (
      'structuredContent' in result &&
      textHolds(content as ContentItem[], compressedContent, result.structuredContent)
    ) {
      delete result.structuredContent;
    }
    return true;
  };

  readNewlineLines(child.stdout, (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    // An unchanged message, and one that cannot be read or written, goes on as it came.
    let out = line;
    try {
      const msg = JSON.parse(trimmed) as JsonRpcMessage;
      if (rewrite(msg, trimmed)) out = JSON.stringify(msg);
    } catch {
      // Not JSON, or nested too deeply
    }
    process.stdout.write(`${out}\n`);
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
