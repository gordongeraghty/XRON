import { defineConfig } from 'tsup';

export default defineConfig([
  {
    entry: { index: 'src/index.ts' },
    format: ['esm', 'cjs'],
    dts: false,
    clean: true,
  },
  {
    entry: {
      'integrations/langchain': 'src/integrations/langchain.ts',
      'integrations/llamaindex': 'src/integrations/llamaindex.ts',
      'integrations/vercel': 'src/integrations/vercel.ts',
    },
    format: ['esm'],
    dts: false,
    external: [
      '@langchain/core',
      '@langchain/core/output_parsers',
      '@langchain/core/documents',
      '@langchain/core/retrievers/document_compressors',
    ],
  },
  {
    entry: {
      bin: 'src/bin.ts',
      cli: 'src/cli/index.ts',
      mcp: 'src/mcp/index.ts',
    },
    format: ['esm'],
    banner: {
      js: '#!/usr/bin/env node',
    },
  },
]);
