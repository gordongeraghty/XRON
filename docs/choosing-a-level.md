# Choosing a level

Use `auto` unless you have a reason not to. Then [measure your own data](#measure-your-own-data).

## Tables must be the top-level value

XRON writes a table (keys once, then one row per object) only when the **top-level value** is an array of two or more objects with the same two or more keys, in the same order. An array inside an object is written inline, with every key repeated, at every level.

Measured with this script on 50 rows of `id`, `name` and `dept`, in characters:

```javascript
import { XRON } from 'xron-format';

const depts = ['Sales', 'Engineering', 'Marketing', 'Support', 'Finance'];
const rows = Array.from({ length: 50 }, (_, i) => ({ id: i + 1, name: `Employee ${i + 1}`, dept: depts[i % 5] }));

for (const value of [rows, { rows }]) {
  console.log(JSON.stringify(value).length, XRON.stringify(value, { level: 'auto' }).length, XRON.stringify(value, { level: 2 }).length);
}
```

| Value passed | JSON | `auto` | Level 2 |
| :--- | ---: | ---: | ---: |
| `rows` | 2,423 | 787 | 645 |
| `{ rows }` | 2,432 | 2,267 | 2,029 |

So pass the array itself, and send the other fields separately:

```javascript
const reply = { total: 2, rows: [{ id: 1, team: 'Sales' }, { id: 2, team: 'Sales' }] };
const { rows: table, ...rest } = reply;
const prompt = `${JSON.stringify(rest)}\n${XRON.stringify(table)}`;
```

## The levels

| Level | What it adds | Use it when |
| :--- | :--- | :--- |
| `1` | Columns named once, one row per object | A person will read the text |
| `2` | Repeated text written once (`@D`), shared starts and ends removed (`@T`), `1`/`0` for booleans | A model reads it and exact values matter. No delta columns |
| `3` | Differences from the row above (`+1`, `+86400s`), repeats (`~`), tabs | Code reads it, or size matters most |
| `auto` | Picks `1`, `2`, `3` or plain JSON by estimated tokens | You do not want to choose |

The library default is `2`. The command line and MCP tools default to `auto`, and `--wrap` always uses it.

The same five records at each level. Each decodes back to the same data with `XRON.parse(text, { strictValidation: true })`.

```json
[
  { "id": 1001, "name": "Alice Johnson", "team": "Paid Search", "active": true, "joined": "2026-01-05" },
  { "id": 1002, "name": "Bob Smith", "team": "Paid Search", "active": true, "joined": "2026-01-06" },
  { "id": 1003, "name": "Carol Williams", "team": "Paid Social", "active": false, "joined": "2026-01-07" },
  { "id": 1004, "name": "Dave Brown", "team": "Paid Search", "active": true, "joined": "2026-01-08" },
  { "id": 1005, "name": "Eve Davis", "team": "Paid Social", "active": true, "joined": "2026-01-09" }
]
```

Level 1:

```text
@v1
@C a0431bc8
@S Entity: id, name, team, active?b, joined
@N5 Entity
1001, Alice Johnson, Paid Search, true, 2026-01-05
1002, Bob Smith, Paid Search, true, 2026-01-06
1003, Carol Williams, Paid Social, false, 2026-01-07
1004, Dave Brown, Paid Search, true, 2026-01-08
1005, Eve Davis, Paid Social, true, 2026-01-09
```

Level 2:

```text
@v2
@C 922e7103
@S A: id, name, team, active?b, joined
@D: Paid Search, Paid Social
@T 4: 2026-01-0{}
@N5 A
1001, Alice Johnson, $0, 1, 5
1002, Bob Smith, $0, 1, 6
1003, Carol Williams, $1, 0, 7
1004, Dave Brown, $0, 1, 8
1005, Eve Davis, $1, 1, 9
```

Level 3 (cells are separated by tabs):

```text
@v3
@C 05261137
@S A: id, name, team, active?b, joined
@D: Paid Search, Paid Social
@X: 0, 4
@N5 A
1001	Alice Johnson	$0	1	2026-01-05
+1	Bob Smith	~	~	+86400s
+1	Carol Williams	$1	0	+86400s
+1	Dave Brown	$0	1	+86400s
+1	Eve Davis	$1	~	+86400s
```

`auto` (cells are separated by tabs):

```text
@v3
@C 5ed8cf9d
@S A: id, name, team, active?b, joined
@X: 4
@N5 A
1001	Alice Johnson	Paid Search	1	2026-01-05
1002	Bob Smith	~	~	+86400s
1003	Carol Williams	Paid Social	0	+86400s
1004	Dave Brown	Paid Search	1	+86400s
1005	Eve Davis	Paid Social	~	+86400s
```

## How `auto` decides

It encodes at all three levels with a token cost model, estimates the tokens of each result and of plain JSON, and returns the lowest. Below the minimum size it returns JSON without trying. The minimum is 0 in the library and the command line, and 150 bytes in `xron_compress` and wrap mode. Data that holds a `BigInt` never falls back to JSON, because JSON cannot store it.

The estimate is built in and can differ from your model's real count. So `auto` can return text that costs more tokens than another choice. `auto` and `analyze` also use different estimates, so `auto` may not pick the smallest number in the `analyze` breakdown.

## When JSON wins

- Small objects: the headers cost more than the keys they replace.
- Nested settings with no repeated records.
- A single record.

For example, `{"server":{"port":8080,"tls":{"enabled":true}},"name":"api"}` comes back from `auto` as that same JSON.

## Lossless is not the same as easy to read

Lossless means that code can decode the text to the same JSON data ([exceptions](reference.md#what-does-not-round-trip)). It does not show that a model answers as well from XRON as from JSON. In delta columns, a model must add values up from earlier rows. To avoid delta columns, use level 2: `level: 2` in the library, `--level 2` in the command line, `level: "2"` in `xron_compress`.

For long tables at level 3, `deltaAnchorInterval: 10` with `deltaMonotonicIntegersOnly: true` writes a full value every ten rows. See [the format](https://github.com/gordongeraghty/XRON/blob/master/FORMAT_SPEC.md#281-anchored-deltas-x-10m-opt-in-v070). We have no test showing that this improves a model's answers.

## Measure your own data

1. Install XRON and a tokenizer in one folder:

   ```bash
   npm install xron-format gpt-tokenizer
   ```

2. Run the command on your file:

   ```bash
   npx xron analyze data.json --exact-tokens
   ```

   For the five records above it prints:

   ```text
   File:            data.json
   JSON size:       524 bytes
   XRON size:       254 bytes
   Byte reduction:  52%
   Input tokens:    144 (exact)
   Output tokens:   130 (exact)
   Token reduction: 10%
   Schemas:         1
   Dict entries:    0
   Delta columns:   1
   Breakdown:       L1=127 L2=129 L3=121
   ```

   "Output tokens" can describe a slightly different text from the one `compress` writes, so it may match no level. Use the script below for the exact count.

3. **Check:** the token lines say `(exact)`. Byte reduction compares with your file as written. Token reduction compares with minified JSON.

The command's token figures can differ from the text `compress` writes ([why](reference.md#analyze-and-recommend)). To count exactly that text:

```javascript
import { readFileSync } from 'node:fs';
import { XRON } from 'xron-format';
import { encode } from 'gpt-tokenizer/encoding/o200k_base';

const data = JSON.parse(readFileSync('data.json', 'utf8'));
for (const [name, text] of [
  ['pretty JSON', JSON.stringify(data, null, 2)],
  ['minified JSON', JSON.stringify(data)],
  ['XRON auto', XRON.stringify(data, { level: 'auto' })],
]) {
  console.log(name, encode(text).length);
}
```

For the five records it prints `pretty JSON 233`, `minified JSON 144` and `XRON auto 121`. `o200k_base` is an OpenAI tokenizer, so counts for other models differ.

Then ask your model the same questions with the JSON and with the XRON, and compare the answers.
