# Upgrading

## From 0.7.1

Install the newest version. The text format is the same, and stored text needs no change.

- **Update soon** if you use the MCP server or wrap mode, or decode XRON text that comes from someone else. 0.7.2 fixes security faults: see the [changelog](../CHANGELOG.md).
- **Check long numbers.** Before 0.7.2, wrap mode, `xron_compress` and `xron compress` rounded most whole numbers above about 9 quadrillion, and some decimals with more than 15 digits, if they were not written as text. Encode such data again from the source.
- Columns named `constructor`, `prototype` or `__proto__` were in the text but were lost when it was read. Read the same text again with 0.7.2.
- `parse` can now return an object with its own `__proto__` key, as `JSON.parse` does. Filter it before you deep-merge data from someone else.
- In wrap mode, tools no longer show an `outputSchema`.

## From 0.4.1 or earlier, or the GitHub 0.7.0 release

**Versions 0.4.1 and earlier can return wrong data with no error**, at the default level too. It happened with ordinary data, for example:

- nested objects whose text holds a comma, quotation marks or a leading `+`, such as a phone number;
- file paths in one Windows folder;
- text that ends in different emoji;
- email addresses in the first column;
- upper-case UUIDs (level 3 and `auto`).

The `v0.7.0` release on GitHub has most of these faults too. It was never published to npm. The full list is in the [changelog](../CHANGELOG.md).

1. Find your version:

   ```bash
   npm ls xron-format
   ```

   If you only use XRON in an MCP app, look at the version in the app's config instead. `@latest` needs no change. Replace an older number, restart the app, and go to step 3.

2. Install the current one. A range such as `^0.4.1` does not pick up 0.7.2, so name it:

   ```bash
   npm install xron-format@latest
   ```

   **Check:** `npm ls xron-format` shows 0.7.2 or newer.

3. Encode stored XRON again **from the original data**. Decoding old text with a new version does not repair a value that was written wrongly.

4. Update every program that reads the text before, or at the same time as, the programs that write it.

## Which version can read which text

XRON text has no release number in it (`@v2` is the level). Read text with the same release that wrote it, or a newer one. In particular:

| Text | Read it with |
| :--- | :--- |
| With a column or key named `constructor`, `prototype` or `__proto__` | 0.7.2 or later. Older versions drop it with no error |
| Written by 0.7.1 or later with a line break in a column name | 0.7.1 or later |
| Written with `deltaAnchorInterval` above 0 | 0.7.0 or later. Older versions can return wrong dates with no error |
| Written by 0.3.x with a date-only value such as `20260401` | Encode again from the source. 0.4.0 and later read it as a number |

## The old packages

`xron-cli` (last 0.3.0) and `xron-mcp` (last 0.2.1) were separate packages. Both are now part of `xron-format`.

```bash
npm uninstall -g xron-cli xron-mcp
npm install -g xron-format
```

In MCP config files, replace a command that runs the `xron-mcp` package with `npx -y xron-format@latest` ([setup](quick-start.md#step-3-add-xron-to-your-mcp-app)).

## Changes that can break your code

- Node.js 20 or newer is needed. 0.4.1 allowed Node.js 18.
- `level: 'auto'` now judges by estimated tokens, so it can choose a different level or plain JSON. Do not compare its output text between versions.
- Keep using `XRON.parse` to read `auto` output, not a check for `@v`.
- From 0.4.0, `BigInt` values are written with a trailing `n`, and date-only text is not compacted.
