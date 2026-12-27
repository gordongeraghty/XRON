# Troubleshooting

## Common problems

| Symptom | Cause | Fix |
| :--- | :--- | :--- |
| XRON barely shrinks my API reply | The records are inside an object, such as `{"rows": [...]}` | Pass the array itself: `XRON.stringify(reply.rows)` ([why](choosing-a-level.md#tables-must-be-the-top-level-value)) |
| `xron_compress` or `auto` returned plain JSON | The input is under the minimum size (150 bytes in the MCP server), or no level has a lower estimate | This is intended. To force XRON, use level `2` |
| Long ID numbers end in zeros, such as `1234567890123456800` | A version before 0.7.2, or your own `JSON.parse`, rounded them | Use `xron-format@latest`. In your own code keep such IDs as text ([details](reference.md#what-does-not-round-trip)) |
| `The JSON holds a number that JavaScript cannot keep exactly` | The same kind of number, at level 1, 2 or 3 | Write the number as text, or use `auto`, which returns the JSON unchanged |
| `parse` logged `Checksum mismatch` but returned data | Strict validation is off | Pass `{ strictValidation: true }` and get the text again |
| `Checksum mismatch` or a row-count error is thrown | The text was cut, edited, or its line endings became CRLF | Send the whole text unchanged |
| A wrapped tool fails with `has an output schema but did not return structured content` | A version before 0.7.2 | Use `xron-format@latest` and restart the app ([details](mcp-guide.md#tools-with-an-output-schema)) |
| On Windows, a wrapped server gets half an argument | A version before 0.7.2, and a space or `&` in an argument | Use `xron-format@latest` and restart the app ([details](mcp-guide.md#windows-arguments-with-spaces-or-)) |
| `xron_decompress` says `has no @C checksum on its second line` | The checksum line was lost, so the text cannot be checked | Get the whole text again |
| `Maximum decoded length exceeded` | The text would decode to more than 100 million characters | If you trust it, decode it with `xron decompress` |
| A command seems to hang | It started the MCP server, which waits for messages. Any word other than `compress`, `decompress`, `analyze` or `doctor` does this | Press Ctrl+C and check the spelling |
| `npx -y xron-format@latest --help` shows only server help | That entry point is the server | `npx -y -p xron-format@latest xron --help` |
| `analyze` says `estimated` | No tokenizer found | [Install one beside XRON](choosing-a-level.md#measure-your-own-data) |
| A tool says `file_path escapes the current workspace` or `File not found` | The server was started in another folder | Move the file into that folder, or start your app from the file's folder |
| `unknown option '-y'` or `Unrecognized flag: -y` when adding the server | Windows PowerShell dropped the two dashes | Keep the quotes: `claude mcp add xron "--" npx -y xron-format@latest` |
| Your agent does not list the `xron` tools | XRON was added to another project, the app has not reloaded the config, or Node is too old | [Add it for every project](quick-start.md#step-3-add-xron-to-your-mcp-app), check `node --version`, restart the app |
| `require('xron-format/vercel')` fails | The subpaths are ESM only | Use `import` |
| A value changed or a key is missing after a round trip | Not JSON data, or a version before 0.7.2 and a column named `constructor`, `prototype` or `__proto__` | See [what does not round-trip](reference.md#what-does-not-round-trip) |
| Data from 0.4.1 or earlier looks wrong | Faults in those versions | [Upgrading](upgrading.md) |

## Collecting diagnostics safely

```bash
node --version
npx -y xron-format@latest --version
npx -y xron-format@latest doctor
npm ls xron-format
```

When you report a problem, send the output of these commands and a small made-up sample that shows it. Do not send real data, environment variables, or a config file that holds passwords or connection strings. Report a security problem privately, as described in the [security policy](../SECURITY.md).
