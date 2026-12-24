# XRON Benchmarks & BPE Token Floor Study

Measured with real `o200k_base` (`gpt-tokenizer`) BPE tokenisation across representative structured JSON payloads.

## 1. BPE Token-Aware `auto` Mode (`v0.5.0` vs `v0.4.1`)

In `v0.4.1`, dictionary (`@D`), delta (`@X`), and substring (`@P`) layers decided strictly by character length. Under real `o200k_base` BPE tokenisation:
- Short English words like `"Sales"` and `"Engineering"` cost **1 BPE token**, whereas `"$0"` costs **2 tokens** and `"%0;"` costs **3 tokens**.
- Small unsigned integers like `245` cost **1 BPE token**, whereas `"+1"` costs **2 tokens**; `51000` costs **2 tokens**, whereas `"+1000"` costs **3 tokens**.

`xron-format@0.5.0` introduces zero-dependency BPE token-cost modelling (`costModel: 'tokens'`, enabled automatically in `level: 'auto'`), eliminating net-negative substitutions while keeping `costModel: 'chars'` available for fixed-level byte-optimised calls.

### 500-Row Employee Dataset (`id`, `name`, `email`, `dept`, `salary`, `active`)

| Encoding | `o200k_base` Tokens | Reduction vs Minified JSON | Round-Trip Verified |
| :--- | :--- | :--- | :--- |
| Minified JSON | `17,502` | Baseline | Yes |
| XRON `v0.5.0` (`level: 'auto'`) | `6,205` | **64.5%** | Yes (`strictValidation: true`) |

## 2. MCP Inline Wire-Byte Ceiling Study (`xron-mcp v0.3.0`)

Late-2026 MCP clients spill or truncate tool responses above a set size:
- VS Code Copilot: `8,192 B` disk spill through v1.145, `20,480 B` from v1.146
- OpenAI Codex CLI: `10,000 B` middle truncation
- Google Antigravity: `10,240 B` disk spill

### 120-Row Analytics / BigQuery Tool Reply

| Mode | Wire Size | `o200k_base` Tokens | Host Inline Fit |
| :--- | :--- | :--- | :--- |
| Raw pretty JSON | `33,542 B` | `11,744` | Spills to disk or is cut in all three (`33,542 B` is over every limit above) |
| `xron-mcp --wrap` (`v0.3.0`) | `4,791 B` (`-85.7%`) | `3,797` (`-67.7%`) | **Fits inline in 1 turn** across Copilot, Codex, and Antigravity |

### Small Payloads (`{"a":1}`, `7 B`)

With `minCompressSize: 150` (default in `xron-mcp`), `{"a":1}` passes through untouched at `7 B` with zero `FORMAT_HINT` inflation.

## 3. Lossless Verification

See [docs/VERIFICATION.md](docs/VERIFICATION.md) for the property corpus, the recorded fuzz results (including the failures independent fuzzing found, now fixed) and what they do not prove.
