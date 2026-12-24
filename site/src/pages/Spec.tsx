export default function Spec() {
  return (
    <main className="max-w-4xl mx-auto px-4 py-10">
      <h1 className="text-3xl font-bold text-gray-900 dark:text-white mb-2">XRON Format Specification</h1>
      <p className="text-gray-500 dark:text-gray-400 mb-8 text-sm">
        Extensible Reduced Object Notation: a lossless serialisation format, CLI, and zero-dependency MCP proxy designed to cut LLM token consumption by up to 80%.
      </p>

      <Section title="Overview">
        <p>
          XRON achieves up to <strong>80% token reduction</strong> versus JSON by applying a deterministic multi-layer compression pipeline:
          schema extraction, positional streaming, BPE-aware dictionary encoding, column templates, substring dictionaries, type-aware compaction, delta compression, and CRC32 integrity verification.
          It is strictly lossless: <code className="text-[#ff6600]">XRON.parse(XRON.stringify(x))</code> reproduces the original value (including <code className="text-[#ff6600]">BigInt</code>; a <code className="text-[#ff6600]">Date</code> comes back as a <code className="text-[#ff6600]">Date</code> or as its ISO string, depending on where it sits).
        </p>
      </Section>

      <Section title="Compression Levels">
        <div className="flex flex-col gap-6">
          <LevelCard
            level={1}
            subtitle="Human-Readable (~60% reduction)"
            description="Extracts repeated object shapes into named schemas and uses positional rows instead of key:value pairs. Nested objects are indented. Output remains easily readable."
            example={`@v1
@C 4f2a9c10
@S User: id, name, department, active, salary
@N5 User
1, Alice Johnson, Sales, true, 50000
2, Bob Smith, Engineering, false, 51000`}
          />
          <LevelCard
            level={2}
            subtitle="Compact (~70% reduction)"
            description="Adds a global dictionary (@D) for repeated multi-token strings, column templates (@T), and compact type encoding. Under level: 'auto', costModel: 'tokens' skips replacing 1-token words like 'Sales' with 2-token '$0' refs."
            example={`@v2
@C 9b12e4a1
@S A: id, name, department, email
@T 3: user*@example.com
@N3 A
1, Alice Johnson, Sales, 1
2, Bob Smith, Engineering, 2
3, Carol Williams, Sales, 3`}
          />
          <LevelCard
            level={3}
            subtitle="Maximum (~80% reduction)"
            description="Adds signed numeric/temporal delta encoding (@X), substring dictionary (@P), and same-as-previous repeat markers (~). Tab-delimited rows align with o200k_base BPE boundaries."
            example={`@v3
@C 8a1f4c2b
@S A: id, name, dept, joined
@X: 0, 3
@N3 A
1001\tAlice\tSales\t20260101T000000Z
+1\tBob\t~\t+86400s
+1\tCarol\tEngineering\t+86400s`}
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
            <SyntaxRow token="@C hex" example="@C 8a1f4c2b" desc="CRC32 integrity checksum verified when strictValidation: true is passed." />
            <SyntaxRow token="@S name: f1, f2" example="@S A: id, name" desc="Schema declaration: defines field order and optional type hints." />
            <SyntaxRow token="@D: v1, v2" example="@D: Sales_APAC" desc="Dictionary header: lists repeated strings referenced by $0..$Z." />
            <SyntaxRow token="@T col: pre*suf" example="@T 3: *@acme.com" desc="Column template: strips shared prefix and suffix across a column." />
            <SyntaxRow token="@P: s1, s2" example="@P: https://api" desc="Substring dictionary: repeated substrings referenced by %N;." />
            <SyntaxRow token="@X: c1, c2" example="@X: 0, 3" desc="Delta column indices: marks columns using +N / -N or +Ns deltas." />
            <SyntaxRow token="@NN schema" example="@N3 A" desc="Cardinality header: signals N rows of the named schema follow." />
            <SyntaxRow token="~" example="~" desc="Repeat marker: reuses the previous row's value in the same column." />
          </tbody>
        </table>
      </Section>

      <Section title="Unified Single-Package API (xron-format v0.7.0)">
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
