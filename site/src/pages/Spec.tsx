export default function Spec() {
  return (
    <main className="max-w-4xl mx-auto px-4 py-10">
      <h1 className="text-3xl font-bold text-gray-900 dark:text-white mb-2">XRON Format Specification</h1>
      <p className="text-gray-500 dark:text-gray-400 mb-8 text-sm">
        Extensible Reduced Object Notation: a lossless serialisation format, CLI, and zero-dependency MCP proxy designed to send JSON records to a language model in fewer tokens.
      </p>

      <Section title="Overview">
        <p>
          XRON applies a deterministic multi-layer pipeline to JSON:
          schema extraction, positional rows, dictionary encoding, column templates, substring dictionaries, type compaction, delta encoding and a CRC32 checksum.
          Tables are made when the top-level value is an array of objects with the same keys in the same order.
          Code can decode the text back to the same JSON data with <code className="text-[#ff6600]">XRON.parse</code>. Keys named <code className="text-[#ff6600]">__proto__</code>, <code className="text-[#ff6600]">constructor</code> and <code className="text-[#ff6600]">prototype</code> are dropped, and an <code className="text-[#ff6600]">undefined</code> table field comes back as <code className="text-[#ff6600]">null</code>.
          A <code className="text-[#ff6600]">BigInt</code> is kept, and a <code className="text-[#ff6600]">Date</code> comes back as a <code className="text-[#ff6600]">Date</code> or as its ISO string, depending on where it sits.
        </p>
      </Section>

      <Section title="Compression Levels">
        <div className="flex flex-col gap-6">
          <LevelCard
            level={1}
            subtitle="Human-Readable"
            description="Names the columns once and writes one row of values per object, with no other shortcuts."
            example={`@v1
@C a0431bc8
@S Entity: id, name, team, active?b, joined
@N5 Entity
1001, Alice Johnson, Paid Search, true, 2026-01-05
1002, Bob Smith, Paid Search, true, 2026-01-06
1003, Carol Williams, Paid Social, false, 2026-01-07
1004, Dave Brown, Paid Search, true, 2026-01-08
1005, Eve Davis, Paid Social, true, 2026-01-09`}
          />
          <LevelCard
            level={2}
            subtitle="Compact"
            description="Adds a dictionary (@D) for repeated text, column templates (@T), 1/0 for booleans and - for null. The library default."
            example={`@v2
@C 922e7103
@S A: id, name, team, active?b, joined
@D: Paid Search, Paid Social
@T 4: 2026-01-0{}
@N5 A
1001, Alice Johnson, $0, 1, 5
1002, Bob Smith, $0, 1, 6
1003, Carol Williams, $1, 0, 7
1004, Dave Brown, $0, 1, 8
1005, Eve Davis, $1, 1, 9`}
          />
          <LevelCard
            level={3}
            subtitle="Maximum"
            description="Adds numeric and date deltas (@X), a substring dictionary (@P), repeat markers (~) and tab separators."
            example={`@v3
@C 05261137
@S A: id, name, team, active?b, joined
@D: Paid Search, Paid Social
@X: 0, 4
@N5 A
1001\tAlice Johnson\t$0\t1\t2026-01-05
+1\tBob Smith\t~\t~\t+86400s
+1\tCarol Williams\t$1\t0\t+86400s
+1\tDave Brown\t$0\t1\t+86400s
+1\tEve Davis\t$1\t~\t+86400s`}
          />
        </div>
      </Section>

      <Section title="Syntax Reference">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="border-b border-gray-200 dark:border-gray-700">
              <th className="text-left py-2 pr-4 text-gray-600 dark:text-gray-300 font-semibold w-36">Token</th>
              <th className="text-left py-2 pr-4 text-gray-600 dark:text-gray-300 font-semibold w-40">Example</th>
              <th className="text-left py-2 text-gray-600 dark:text-gray-300 font-semibold">Description</th>
            </tr>
          </thead>
          <tbody className="font-mono text-xs">
            <SyntaxRow token="@vN" example="@v3" desc="Version header: specifies the XRON compression level (1, 2, or 3)." />
            <SyntaxRow token="@C hex" example="@C 8a1f4c2b" desc="CRC32 checksum, always checked. A mismatch logs a warning, or throws with strictValidation: true." />
            <SyntaxRow token="@S name: f1, f2" example="@S A: id, name" desc="Schema declaration: defines field order and optional type hints." />
            <SyntaxRow token="@D: v1, v2" example="@D: Paid Search" desc="Dictionary header: lists repeated strings referenced by $0, $1 and so on." />
            <SyntaxRow token="@T col: pre{}suf" example="@T 4: 2026-01-0{}" desc="Column template: the text around {} is shared by every cell of that column (counted from 0)." />
            <SyntaxRow token="@P: s1, s2" example="@P: https://example.com/" desc="Substring dictionary: repeated substrings referenced by %N;." />
            <SyntaxRow token="@X: c1, c2" example="@X: 0, 4" desc="Delta column indices: marks columns using +N / -N or +Ns deltas." />
            <SyntaxRow token="@NN schema" example="@N5 A" desc="Cardinality header: signals N rows of the named schema follow." />
            <SyntaxRow token="~" example="~" desc="Repeat marker: reuses the previous row's value in the same column." />
          </tbody>
        </table>
      </Section>

      <Section title="Unified Single-Package API (xron-format v0.7.1)">
        <CodeBlock>{`import { XRON } from 'xron-format'
import { XRONOutputParser } from 'xron-format/langchain'
import { XRONDocumentCompressor } from 'xron-format/llamaindex'
import { xronMiddleware } from 'xron-format/vercel'

// BPE token-aware 'auto' mode (returns raw JSON if payload < minCompressSize)
const encoded = XRON.stringify(data, { level: 'auto', minCompressSize: 150 })
const restored = XRON.parse(encoded, { strictValidation: true })
const stats = await XRON.analyze(data)

// CLI & Dual-Mode MCP (same package, zero third-party runtime deps)
// npx -y xron-format@latest                 -> Standalone MCP server
// npx -y xron-format@latest --wrap <cmd>    -> Compression proxy for noisy MCPs
// npx -y xron-format@latest doctor          -> 15-second self-test
// npx -y xron-format@latest compress data.json`}</CodeBlock>
      </Section>
    </main>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-10">
      <h2 className="text-lg font-semibold text-gray-800 dark:text-gray-200 border-b border-gray-200 dark:border-gray-700 pb-2 mb-4">
        {title}
      </h2>
      <div className="text-gray-700 dark:text-gray-300 text-sm leading-relaxed">
        {children}
      </div>
    </section>
  )
}

function LevelCard({
  level,
  subtitle,
  description,
  example,
}: {
  level: number
  subtitle: string
  description: string
  example: string
}) {
  return (
    <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 overflow-hidden shadow-sm">
      <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-800 flex items-center gap-3">
        <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#ff6600]/15 text-[#ff6600]">
          Level {level}
        </span>
        <span className="text-sm font-medium text-gray-600 dark:text-gray-300">{subtitle}</span>
      </div>
      <div className="p-4">
        <p className="text-gray-600 dark:text-gray-400 text-sm mb-3">{description}</p>
        <pre className="font-mono text-xs bg-gray-50 dark:bg-gray-950 p-3 rounded-lg overflow-x-auto text-gray-800 dark:text-gray-200 leading-relaxed">
          {example}
        </pre>
      </div>
    </div>
  )
}

function SyntaxRow({ token, example, desc }: { token: string; example: string; desc: string }) {
  return (
    <tr className="border-b border-gray-100 dark:border-gray-800">
      <td className="py-2 pr-4 text-[#ff6600] font-semibold">{token}</td>
      <td className="py-2 pr-4 text-emerald-600 dark:text-emerald-400">{example}</td>
      <td className="py-2 font-sans text-gray-600 dark:text-gray-400">{desc}</td>
    </tr>
  )
}

function CodeBlock({ children }: { children: string }) {
  return (
    <pre className="font-mono text-xs bg-gray-50 dark:bg-gray-950 border border-gray-200 dark:border-gray-700 p-4 rounded-xl overflow-x-auto text-gray-800 dark:text-gray-200 leading-relaxed">
      {children}
    </pre>
  )
}
