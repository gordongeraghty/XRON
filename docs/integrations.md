# Integrations

Three helpers for common frameworks. They are **ESM only**: use `import`. The main `xron-format` package also works with `require`.

All of them encode tables only when you give them an array of records. If your data is `{ rows: [...] }`, pass `rows` ([why](choosing-a-level.md#tables-must-be-the-top-level-value)).

## Plain SDK use

Any model SDK takes text, so compress before you build the prompt:

```typescript
import { XRON } from 'xron-format';

const reply = { total: 2, rows: [{ id: 1, team: 'Sales' }, { id: 2, team: 'Sales' }] };
const table = XRON.stringify(reply.rows, { level: 2 });
const prompt = `Total rows: ${reply.total}\nThe rows, in XRON format (@S names the columns, $0 refers to @D):\n${table}`;
```

Complete samples for the OpenAI, Anthropic and Google Gemini SDKs are in [examples](https://github.com/gordongeraghty/XRON/blob/master/examples/README.md).

## Vercel AI SDK

```typescript
import { compressDataForPrompt, createXRONMessage, xronMiddleware } from 'xron-format/vercel';

const rows = [
  { id: 1, name: 'Alice', team: 'Paid Search' },
  { id: 2, name: 'Bob', team: 'Paid Search' },
  { id: 3, name: 'Carol', team: 'Paid Social' },
];

const text = compressDataForPrompt(rows);
const message = createXRONMessage('system', rows, { level: 2 });
const messages = xronMiddleware([
  { role: 'system', content: JSON.stringify(rows) },
  { role: 'user', content: 'Which team has the most people?' },
]);
```

- The default level is `auto`, so the result can be plain JSON.
- `xronMiddleware` is a function over a list of messages. It replaces string content that is a JSON array, and leaves other content alone. It is not an AI SDK `wrapLanguageModel` middleware.
- `message.content` above is:

```text
@v2
@C 31131dcf
@S A: id, name, team
@D: Paid Search
@N3 A
1, Alice, $0
2, Bob, $0
3, Carol, Paid Social
```

## LangChain

Install the peer dependency with `npm install xron-format @langchain/core`.

```typescript
import { Document } from '@langchain/core/documents';
import { XRONDocumentCompressor, XRONOutputParser } from 'xron-format/langchain';

const [packed] = await new XRONDocumentCompressor().compressDocuments(
  [
    new Document({ pageContent: 'First chunk', metadata: { source: 'a.md' } }),
    new Document({ pageContent: 'Second chunk', metadata: { source: 'b.md' } }),
  ],
  'query',
);

const value = await new XRONOutputParser().parse(packed.pageContent);
```

`packed.pageContent` is:

```text
@v2
@C 8aed0ff2
@S A: pageContent, source
@N2 A
First chunk, a.md
Second chunk, b.md
```

- The compressor uses level 2 and merges each document's metadata into its row. A metadata key named `pageContent` replaces the text.
- A table needs at least two documents with the same metadata keys, in the same order.
- The output parser removes code fences and does not use strict validation. To have damaged text throw, call `XRON.parse(text, { strictValidation: true })` yourself.

## LlamaIndex.TS

No LlamaIndex package is needed. The compressor takes plain objects with `text` and optional `metadata`.

```typescript
import { XRONDocumentCompressor, XRONOutputParser } from 'xron-format/llamaindex';

const packed = new XRONDocumentCompressor().compressDocuments([
  { text: 'First chunk', metadata: { source: 'a.md' } },
  { text: 'Second chunk', metadata: { source: 'b.md' } },
]);

const value = new XRONOutputParser().parse(packed.text);
```

The same notes apply as for LangChain. Here the key that would replace the text is `text`.
