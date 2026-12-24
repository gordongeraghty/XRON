# LinkedIn Post (Wednesday 360Brew Format: Link-Free Body + First Comment)

## Post Body

```text
I don't really post on here much, to be honest, unless I've built something practical that fixed a real bottleneck in my own day-to-day work.

Over the past few months, while wiring BigQuery, Google Ads, and Meta reporting tables into AI agents, I kept hitting the same wall. JSON was designed for web APIs, not per-token billing or tight context windows.

When an agent pulls a 120-row campaign performance table, standard pretty JSON comes back at roughly 33.5 KB (around 11,700 tokens). Half of that bill is just repeated column names, quotes, braces, and redundant labels like campaign names or currency codes paid for 120 times in a row. Worse still, once a tool reply passes 8 to 10 KB, most coding and agent tools silently spill the response to disk and burn a second turn just trying to read it back.

It felt a bit mad paying frontier model rates to read curly braces, so I built XRON (Extensible Reduced Object Notation) and open-sourced the full TypeScript engine and MCP proxy under MIT.

Under the bonnet, it is a deterministic 9-layer encoder with zero runtime dependencies, not an LLM summariser:
1. It strips repeated keys into a single schema header and streams rows positionally.
2. It compresses repeated multi-token labels, shared email or URL templates, and long sequential IDs or timestamps using a BPE token-aware cost model.
3. Every XRON-encoded table carries a CRC32 integrity checksum and a row count guard, and XRON.parse(XRON.stringify(data)) is built to give back data identical to your original JSON. The test record, including the bugs found on the way, is in the repo.
4. On that same 120-row ad reporting payload, `xron-format --wrap` shrinks 33.5 KB (11,744 tokens) down to 4.79 KB (3,797 tokens), keeping the entire table inline in a single turn. And if you feed it a tiny config object where headers would cost more than they save, auto mode simply returns raw JSON so you never go backwards.

If you are passing reporting tables, CRM exports, or database rows through LLM workflows, let me know what you make of it and where context bloat hits your stack hardest.

#MCP #OpenSource
```

## First Comment (Post Immediately After Publishing)

```text
GitHub repo & unified MCP proxy (xron-format): https://github.com/gordongeraghty/XRON
Live tokeniser playground (JSON vs YAML vs TOON vs XRON): https://gordongeraghty.github.io/XRON/
Full write-up (including the edge cases where raw JSON beats XRON): https://gordongeraghty.com/work/xron
```
