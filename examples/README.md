# XRON Examples

Runnable examples showing how to integrate XRON into real-world AI workflows. Each example is a self-contained TypeScript file you can run with `tsx`, except `batch-cost-analysis`, which runs with plain `node` after a build.

## Quick Start

```bash
npm install xron-format
```

## SDK Examples

Drop-in integration with every major AI provider:

| File | Stack | What It Shows |
|------|-------|---------------|
| [`openai-node.ts`](openai-node.ts) | OpenAI Node SDK | Compress structured data before a chat completion |
| [`anthropic-sdk.ts`](anthropic-sdk.ts) | Anthropic SDK | Compress tool output before passing to Claude |
| [`google-gemini.ts`](google-gemini.ts) | Google Gemini SDK | Compress inventory data for Gemini analysis |

## Cookbook

Production integration patterns for popular AI stacks:

| File | Stack | What It Shows |
|------|-------|---------------|
| [`cookbook/vercel-ai-sdk.ts`](cookbook/vercel-ai-sdk.ts) | Vercel AI SDK | `generateText` and `streamText` with XRON-compressed context |
| [`cookbook/langchain-parser.ts`](cookbook/langchain-parser.ts) | LangChain | Custom `XRONOutputParser` for chain pipelines |
| [`cookbook/pinecone-rag.ts`](cookbook/pinecone-rag.ts) | Pinecone + OpenAI | Compress RAG retrieval payloads before prompt injection |
| [`cookbook/mcp-tool-compression.ts`](cookbook/mcp-tool-compression.ts) | MCP | Manual tool response compression in a custom MCP server |
| [`cookbook/batch-cost-analysis.ts`](cookbook/batch-cost-analysis.ts) | CLI utility | Measure token savings and cost projections across JSON files |

## Running Examples

All examples are TypeScript and can be run with `tsx`, except `batch-cost-analysis`, which runs with plain `node` after a build:

```bash
npx tsx examples/openai-node.ts
npx tsx examples/google-gemini.ts
node examples/cookbook/batch-cost-analysis.ts data/*.json  # after `npm run build`, Node 24
```

Set the relevant API key before running SDK examples:

```bash
export OPENAI_API_KEY="sk-..."
export ANTHROPIC_API_KEY="sk-ant-..."
export GOOGLE_API_KEY="..."
```

## Token Savings Preview

The batch cost analysis tool estimates savings (characters / 3.7). With no arguments it runs a built-in demo (after `npm run build`, Node 24):

```bash
node examples/cookbook/batch-cost-analysis.ts
```

Output:
```
Usage (after `npm run build`, Node 24): node examples/cookbook/batch-cost-analysis.ts [--price <usd>] file1.json file2.json ...

Running demo with sample data...

JSON:           56,649 chars
XRON (auto):    13,697 chars
Reduction:      76%
Tokens saved:   ~11,609 per request
To see a cost estimate, pass --price <usd> (USD per 1M input tokens).
```

Run it against your own file and add a cost estimate. 2.00 is a placeholder: use your provider's current price per 1M input tokens.

```bash
node examples/cookbook/batch-cost-analysis.ts --price 2.00 your-data.json
```
