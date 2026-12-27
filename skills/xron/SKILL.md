---
name: xron
description: Compress large arrays of JSON records with XRON so they cost fewer tokens. Use when about to read a large JSON file of rows, when setting up an MCP server that returns many rows, or when code passes database or API results to a model.
---

# XRON

XRON writes an array of records with the keys once. Code can decode it back to the same JSON data.

## Check the shape first

It makes a table only when the **top-level value** is an array of two or more objects with the same two or more keys, in the same order. `{"rows": [...]}` gets little benefit. In code, pass the array itself (`XRON.stringify(reply.rows)`) and send the other fields separately.

## When it saves tokens

| Situation | Do this |
| :--- | :--- |
| A large JSON file you have not read yet | Call `xron_compress` with `file_path`, and do not open the file another way |
| A server that returns large arrays | Wrap it: `npx -y xron-format@latest --wrap <command>` |
| Code that builds a prompt | Use `XRON.stringify` before the model call |
| The JSON is already in the conversation | Do nothing. Passing it as `json_text` costs more, not less |

## Tools

- `xron_compress`: `file_path` or `json_text`, optional `level` (`"auto"`, `"1"`, `"2"`, `"3"`). Use `"2"` when you must read exact values.
- `xron_analyze`: `file_path` or `json_text`. Reports sizes and token counts. Run it if you are unsure.
- `xron_decompress`: `xron_text`. Returns JSON and throws on damaged text.

`file_path` is limited to the folder the server was started in.

## Reading XRON

| Mark | Meaning |
| :--- | :--- |
| `@S A: f1, f2` | Column names |
| `@N5 A` | Five rows follow |
| `@D: a, b` then `$0`, `$1` | Repeated text and references to it |
| `@T 1: pre{}post` | Column 1 (counted from 0) has this text around each cell |
| `@P: text` then `%0;` | A repeated fragment |
| `@X: 0, 3` | These columns hold differences: `+1`, `+86400s` (seconds) |
| `~` | Same as the row above |
| `-` | `null` |
| `@C` | Checksum |

When exact values matter, compress with level `"2"`, which has no delta columns. Do not add deltas up yourself. `xron_decompress` also gives exact values, but it puts the full JSON in the conversation.

## Library

```typescript
import { XRON } from 'xron-format';

const data = [
  { id: 1, team: 'Sales' },
  { id: 2, team: 'Sales' },
];
const text = XRON.stringify(data, { level: 'auto', minCompressSize: 150 });
const back = XRON.parse(text, { strictValidation: true });
```

Keys named `__proto__`, `constructor` or `prototype` are dropped on parse. Rename them first.

More: [MCP guide](https://github.com/gordongeraghty/XRON/blob/master/docs/mcp-guide.md) and [reference](https://github.com/gordongeraghty/XRON/blob/master/docs/reference.md).
