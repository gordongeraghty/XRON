const argv = process.argv.slice(2);
const cmd = argv[0];

if (
  cmd === 'compress' ||
  cmd === 'decompress' ||
  cmd === 'analyze'
) {
  await import('./cli/index.js');
} else {
  if (cmd === 'mcp') {
    process.argv = [process.argv[0], process.argv[1], ...argv.slice(1)];
  }
  await import('./mcp/index.js');
}

export {};
