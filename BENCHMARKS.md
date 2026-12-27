# XRON Benchmarks

Token counts use the real `o200k_base` tokenizer (`gpt-tokenizer`). Results depend on your data. Both JSON baselines are given: pretty (two-space indent) and minified.

## 1. Results for 0.7.1

Build first: `npm ci && npm run build && npm ci --prefix site`.

### 500-row employee table (`id`, `name`, `email`, `department`, `active`, `salary`)

`node scripts/token-table.mjs`:

| Encoding | `o200k_base` Tokens | Reduction vs Minified JSON | Reduction vs Pretty JSON |
| :--- | ---: | ---: | ---: |
| Pretty JSON | 25,502 | | Baseline |
| Minified JSON | 15,002 | Baseline | |
| `level: 3` | 7,973 | 46.9% | 68.7% |
| `level: 3, costModel: 'tokens'` | 6,556 | 56.3% | 74.3% |
| `level: 'auto'` | 6,556 | 56.3% | 74.3% |

### 120-row tool reply through `--wrap`

`node scripts/mcp-reply-size.mjs` (Node 24), with the playground's `mcp-ads-120` rows. The reply includes the one-line legend.

| Text | Bytes | `o200k_base` Tokens | `--wrap` reply is smaller by |
| :--- | ---: | ---: | :--- |
| `--wrap` reply | 5,093 | 3,601 | |
| Pretty JSON | 31,224 | 11,434 | 83.7% of bytes, 68.5% of tokens |
| Minified JSON | 23,303 | 7,354 | 78.1% of bytes, 51.0% of tokens |

## 2. Older results

These are kept as recorded. Their datasets are not in this repository, so they cannot be reproduced from here.

### BPE token-aware `auto` mode (`v0.5.0` vs `v0.4.1`)

In `v0.4.1`, dictionary (`@D`), delta (`@X`), and substring (`@P`) layers decided strictly by character length. Under real `o200k_base` BPE tokenisation:
- Short English words like `"Sales"` and `"Engineering"` cost **1 BPE token**, whereas `"$0"` costs **2 tokens** and `"%0;"` costs **3 tokens**.
- Small unsigned integers like `245` cost **1 BPE token**, whereas `"+1"` costs **2 tokens**; `51000` costs **2 tokens**, whereas `"+1000"` costs **3 tokens**.

Version 0.5.0 (not published to npm) introduced zero-dependency BPE token-cost modelling (`costModel: 'tokens'`, enabled automatically in `level: 'auto'`), reducing net-negative substitutions while keeping `costModel: 'chars'` available for fixed-level byte-optimised calls.

500-row employee dataset (`id`, `name`, `email`, `dept`, `salary`, `active`), measured with `v0.5.0`:

| Encoding | `o200k_base` Tokens | Reduction vs Minified JSON |
| :--- | :--- | :--- |
| Minified JSON | `17,502` | Baseline |
| XRON `v0.5.0` (`level: 'auto'`) | `6,205` | **64.5%** |

### 120-row analytics / BigQuery tool reply (`xron-mcp v0.3.0`)

| Mode | Wire Size | `o200k_base` Tokens | Against host limits |
| :--- | :--- | :--- | :--- |
| Raw pretty JSON | `33,542 B` | `11,744` | Over all three limits below |
| `xron-mcp --wrap` (`v0.3.0`) | `4,791 B` (`-85.7%`) | `3,797` (`-67.7%`) | Below all three limits |

The limits used were VS Code Copilot (`8,192 B`, `20,480 B` from v1.146), OpenAI Codex CLI (`10,000 B`) and Google Antigravity (`10,240 B`). Current figures are in the [MCP guide](docs/mcp-guide.md#host-size-limits).

### Small payloads (`{"a":1}`, `7 B`)

With `minCompressSize: 150` (default in `--wrap`), `{"a":1}` passes through untouched at `7 B`, with no legend line.

## 3. Lossless Verification

See [docs/VERIFICATION.md](docs/VERIFICATION.md) for the property corpus, the recorded fuzz results (including the failures independent fuzzing found, now fixed) and what they do not prove.
