---
name: xron
description: Compress structured data with XRON to reduce LLM token usage by up to 80%, depending on the data. Use when handling large JSON datasets, API responses, or database results in agent conversations.
---

# XRON Compression Skill

When you encounter large structured JSON data (arrays of objects, API responses, database query results), compress it with XRON to save tokens and stay underneath 8-10 KiB MCP inline output limits.

## When to Use
- Receiving large JSON responses from MCP tools (BigQuery, Google Ads, Postgres, REST APIs)
- Storing structured data in context or memory
- Passing data between agents
- Any JSON array with 3+ objects sharing the same schema

## How to Compress
```typescript
import { XRON } from 'xron-format';
const compressed = XRON.stringify(data, { level: 'auto', minCompressSize: 150 });
```

## How to Decompress
```typescript
const original = XRON.parse(compressed, { strictValidation: true });
```

## Reading XRON Format
XRON is human-readable. Key patterns:
- `@v2` / `@v3`: version header
- `@C <hex>`: CRC32 payload integrity checksum
- `@S Name: field1, field2`: schema definition
- `@D: val1, val2`: dictionary (repeated multi-token values)
- `@X: col1, col2`: delta-encoded column indices
- `@N<count> <schema>`: row cardinality guard
- `$0`, `$1`: dictionary references
- `+1`, `+5`, `+86400s`: numeric or temporal delta values
- `~`: repeat previous row's value in the same column

## Rules
- Always use `level: 'auto'` unless you have a specific reason not to.
- XRON is lossless: `XRON.parse(XRON.stringify(data))` gives back the same JSON data.
- Do NOT compress payloads smaller than `150` bytes; `level: 'auto'` with `minCompressSize: 150` returns raw JSON automatically.
- For files and pipes, use the CLI: `npx -y xron-format@latest compress data.json`.
