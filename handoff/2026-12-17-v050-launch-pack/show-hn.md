# Hacker News (`Show HN`)

- **Title:** `Show HN: XRON - Lossless JSON serialization and MCP proxy cutting LLM tokens up to 80%`
- **URL:** `https://github.com/gordongeraghty/XRON`
- **Timing:** Tuesday to Thursday, 8:00 to 10:00 AM US Eastern (00:00 to 02:00 Melbourne AEDT)

## First Comment

```text
Hi HN, I built XRON (Extensible Reduced Object Notation) after watching analytics and database MCP tools burn 10k-30k tokens per turn sending repeated JSON keys and boilerplate strings into coding and data agents.

Two things bothered me about existing compact LLM formats (like TOON and TRON) when I tested them properly:

1. Silent round-trip corruption: My own early 0.3.0 release looked fine on example unit tests, then failed 55.7% of payloads when hit with an independent property fuzzer (colon collisions, UTC offsets, fractional seconds, base-62 dictionary overflow past 62 entries, 8-digit integers colliding with compact dates, BigInt precision loss). I spent 0.4.0 fixing all 33 corruption classes and recorded the failure rates in docs/VERIFICATION.md. Current failure rate across the property corpus and 36,000+ adversarial fuzz cases is 0.

2. Character savings vs actual BPE tokens: Shrinking characters can actually increase GPT/Claude tokens. Under o200k_base, "Sales" is 1 token while "$0" is 2 tokens, and "245" is 1 token while "+1" is 2 tokens. Since v0.5.0, auto mode uses a zero-dependency BPE token cost model across dictionary (@D), substring (@P), and delta (@X) layers, and returns raw JSON whenever XRON headers would not save tokens.

Everything ships in one zero-third-party-dependency package (`xron-format@0.7.0`):
- Library & subpath adapters (`xron-format`, `/langchain`, `/llamaindex`, `/vercel`) with CRC32 `@C` checksums and `@N` row guards.
- CLI & dual-mode stdio MCP server (`npx -y xron-format@latest`) + `--wrap <cmd>` proxy that compresses JSON responses from any existing MCP server before they hit the model (shrinking a 33.5 KB / 120-row query to 4.79 KB so it also stays under VS Code Copilot's cutoff (8 KB through v1.145, 20 KB from v1.146) and the 10 KB cutoffs in Codex and Antigravity).

Live playground (runs real o200k_base in the browser and verifies XRON.parse round-trip on every keystroke, including payloads where XRON loses to JSON): https://gordongeraghty.github.io/XRON/

Happy to dig into the BPE failure cases or where lossless text formats hit their information floor.
```
