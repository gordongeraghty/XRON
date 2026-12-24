import { useState, useMemo, useCallback, useRef } from 'react'
import { XRON } from 'xron-format'
import { PRESETS } from '../data/presets'
import DatasetSelector from '../components/DatasetSelector'
import FormatPanel from '../components/FormatPanel'
import TokenBar from '../components/TokenBar'
import { ALL_FORMATS, FORMAT_LABELS, FormatId, formatData, verifyRoundTrip } from '../utils/formatters'
import { countTokens } from '../utils/tokenizer'

type TabId = 'presets' | 'custom'

type FormatResult = {
  content: string
  tokens: number
  error?: string
  /** Set when decoding this format's own output failed to reproduce the input. */
  roundTrip?: string
}

const DEFAULT_ACTIVE: FormatId[] = ['json', 'toon', 'tron', 'xron-2', 'xron-3', 'xron-auto']

export default function Playground() {
  const [tab, setTab] = useState<TabId>('presets')
  const [presetId, setPresetId] = useState(PRESETS[0].id)
  const [customJson, setCustomJson] = useState('{\n  "hello": "world"\n}')
  const [customError, setCustomError] = useState<string | null>(null)
  const [activeFormats, setActiveFormats] = useState<FormatId[]>(DEFAULT_ACTIVE)
  const [baseline, setBaseline] = useState<FormatId>('json')
  const [highlightTokens, setHighlightTokens] = useState(false)

  const data = useMemo(() => {
    if (tab === 'presets') {
      const preset = PRESETS.find(p => p.id === presetId)
      return preset ? preset.data() : null
    } else {
      try {
        return JSON.parse(customJson)
      } catch {
        return null
      }
    }
  }, [tab, presetId, customJson])

  const handleCustomChange = useCallback((val: string) => {
    setCustomJson(val)
    try {
      JSON.parse(val)
      setCustomError(null)
    } catch (e: unknown) {
      setCustomError(e instanceof Error ? e.message : 'Invalid JSON')
    }
  }, [])

  const formatResults = useMemo(() => {
    if (!data) return {} as Record<FormatId, FormatResult>
    const results: Partial<Record<FormatId, FormatResult>> = {}
    for (const fmt of ALL_FORMATS) {
      try {
        const content = formatData(data, fmt)
        // Encode then decode: a format that claims losslessness has to prove it
        // here, on the page people use to evaluate it.
        results[fmt] = {
          content,
          tokens: countTokens(content),
          roundTrip: verifyRoundTrip(data, fmt, content) ?? undefined,
        }
      } catch (e: unknown) {
        results[fmt] = {
          content: '',
          tokens: 0,
          error: e instanceof Error ? e.message : 'Unknown error',
        }
      }
    }
    return results as Record<FormatId, FormatResult>
  }, [data])

  const tokenCounts = useMemo(() => {
    const counts: Partial<Record<FormatId, number>> = {}
    for (const fmt of ALL_FORMATS) {
      counts[fmt] = formatResults[fmt]?.tokens ?? 0
    }
    return counts as Record<FormatId, number>
  }, [formatResults])

  const charCounts = useMemo(() => {
    const counts: Partial<Record<FormatId, number>> = {}
    for (const fmt of ALL_FORMATS) {
      counts[fmt] = formatResults[fmt]?.content.length ?? 0
    }
    return counts as Record<FormatId, number>
  }, [formatResults])

  const recommendation = useMemo(() => {
    if (!data) return null
    try {
      return XRON.recommend(data)
    } catch {
      return null
    }
  }, [data])

  // Detect whether auto mode fell back to raw JSON (Never-Worse Guarantee)
  const autoUsedJson = useMemo(() => {
    const autoContent = formatResults['xron-auto']?.content ?? ''
    const jsonContent = formatResults['json']?.content ?? ''
    return autoContent.length > 0 && autoContent === jsonContent
  }, [formatResults])

  const kpi = useMemo(() => {
    const jsonTokens = tokenCounts['json'] ?? 0
    const autoTokens = tokenCounts['xron-auto'] ?? 0
    const jsonContent = formatResults['json']?.content ?? ''
    const autoContent = formatResults['xron-auto']?.content ?? ''
    const jsonBytes = new TextEncoder().encode(jsonContent).length
    const autoBytes = new TextEncoder().encode(autoContent).length
    const tokPct = jsonTokens > 0 ? Math.round(((jsonTokens - autoTokens) / jsonTokens) * 100) : 0
    const bytePct = jsonBytes > 0 ? Math.round(((jsonBytes - autoBytes) / jsonBytes) * 100) : 0
    const roundTripOk = !formatResults['xron-auto']?.error && !formatResults['xron-auto']?.roundTrip
    return {
      jsonTokens,
      autoTokens,
      tokPct,
      jsonBytes,
      autoBytes,
      bytePct,
      roundTripOk,
      fitsCopilot: autoBytes <= 7800,
      fitsAntigravity: autoBytes <= 8800,
    }
  }, [tokenCounts, formatResults])

  const [showCaveats, setShowCaveats] = useState(false)
  const [showWhySmaller, setShowWhySmaller] = useState(false)
  const [copiedXron, setCopiedXron] = useState(false)
  const [sharedStats, setSharedStats] = useState(false)

  const baselineTokens = tokenCounts[baseline] ?? 0

  const toggleFormat = (fmt: FormatId) => {
    setActiveFormats(prev =>
      prev.includes(fmt) ? prev.filter(f => f !== fmt) : [...prev, fmt]
    )
  }

  const handleCopyXron = () => {
    const xronContent = formatResults['xron-auto']?.content ?? formatResults['xron-3']?.content ?? ''
    if (!xronContent) return
    navigator.clipboard.writeText(xronContent).then(() => {
      setCopiedXron(true)
      setTimeout(() => setCopiedXron(false), 1500)
    })
  }

  const handleShareStats = () => {
    const jsonTokens = tokenCounts['json'] ?? 0
    const xronTokens = tokenCounts['xron-auto'] ?? tokenCounts['xron-3'] ?? 0
    if (jsonTokens === 0) return
    const pct = Math.round(((jsonTokens - xronTokens) / jsonTokens) * 100)
    const text = `I compressed my JSON by ${pct}% using XRON! https://github.com/gordongeraghty/XRON`
    navigator.clipboard.writeText(text).then(() => {
      setSharedStats(true)
      setTimeout(() => setSharedStats(false), 2000)
    })
  }

  return (
    <main className="max-w-screen-xl mx-auto px-4 py-8">
      {/* Page title */}
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-1">Playground</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Compare token usage across different formats using GPT-4o tokenization (o200k_base).
        </p>
      </div>

      {/* KPI Summary Strip */}
      {data && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
          <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4">
            <div className="text-[11px] font-semibold uppercase tracking-widest text-gray-500 dark:text-gray-400">
              o200k_base Tokens
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-xl font-bold text-gray-900 dark:text-white tabular-nums">
                {kpi.autoTokens.toLocaleString()}
              </span>
              <span className="text-xs font-semibold text-[#ff6600]">
                {kpi.tokPct > 0 ? `-${kpi.tokPct}%` : '0%'}
              </span>
            </div>
            <div className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5 tabular-nums">
              from {kpi.jsonTokens.toLocaleString()} JSON tokens
            </div>
          </div>

          <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4">
            <div className="text-[11px] font-semibold uppercase tracking-widest text-gray-500 dark:text-gray-400">
              UTF-8 Wire Size
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-xl font-bold text-gray-900 dark:text-white tabular-nums">
                {kpi.autoBytes.toLocaleString()} B
              </span>
              <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                {kpi.bytePct > 0 ? `-${kpi.bytePct}%` : '0%'}
              </span>
            </div>
            <div className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5 tabular-nums">
              from {kpi.jsonBytes.toLocaleString()} B JSON
            </div>
          </div>

          <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4">
            <div className="text-[11px] font-semibold uppercase tracking-widest text-gray-500 dark:text-gray-400">
              Lossless Round-Trip
            </div>
            <div className="mt-1 flex items-center gap-2">
              <span className={`inline-block w-2.5 h-2.5 rounded-full ${kpi.roundTripOk ? 'bg-emerald-500' : 'bg-red-500'}`} />
              <span className={`text-base font-bold ${kpi.roundTripOk ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500'}`}>
                {kpi.roundTripOk ? 'Verified' : 'Failed'}
              </span>
            </div>
            <div className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
              parse(stringify(x)) === x
            </div>
          </div>

          <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4">
            <div className="text-[11px] font-semibold uppercase tracking-widest text-gray-500 dark:text-gray-400">
              MCP Inline Fit
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              <span className={`px-2 py-0.5 rounded text-[11px] font-medium ${kpi.fitsCopilot ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'}`}>
                Copilot 8K: {kpi.fitsCopilot ? 'Inline' : 'Spills'}
              </span>
              <span className={`px-2 py-0.5 rounded text-[11px] font-medium ${kpi.fitsAntigravity ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'}`}>
                Codex/AG 10K: {kpi.fitsAntigravity ? 'Inline' : 'Spills'}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-1 mb-6 border-b border-gray-200 dark:border-gray-700" role="tablist" aria-label="Data source">
        {(['presets', 'custom'] as TabId[]).map(t => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            aria-controls={`tabpanel-${t}`}
            id={`tab-${t}`}
            onClick={() => setTab(t)}
            className={`px-4 py-2 text-sm font-medium rounded-t transition-colors border-b-2 -mb-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ff6600] ${
              tab === t
                ? 'border-[#ff6600] text-[#ff6600] bg-[#ff6600]/10'
                : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'
            }`}
          >
            {t === 'presets' ? 'Presets' : 'Custom Data'}
          </button>
        ))}
      </div>

      {/* Input section */}
      <div className="mb-6" role="tabpanel" id={`tabpanel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === 'presets' ? (
          <DatasetSelector selectedId={presetId} onChange={setPresetId} />
        ) : (
          <div className="flex flex-col gap-1">
            <label htmlFor="custom-json" className="text-xs font-semibold uppercase tracking-widest text-gray-500 dark:text-gray-400">
              Paste JSON
            </label>
            <textarea
              id="custom-json"
              value={customJson}
              onChange={e => handleCustomChange(e.target.value)}
              rows={8}
              spellCheck={false}
              aria-invalid={!!customError}
              aria-describedby="custom-json-feedback"
              className={`w-full font-mono text-sm px-3 py-2 rounded-lg border bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 resize-y ${
                customError
                  ? 'border-red-400 focus:ring-red-400'
                  : 'border-emerald-400 focus:ring-emerald-400'
              }`}
            />
            <div id="custom-json-feedback" role={customError ? "alert" : undefined}>
              {customError && (
                <p className="text-xs text-red-500 dark:text-red-400 mt-0.5">{customError}</p>
              )}
              {!customError && (
                <p className="text-xs text-emerald-600 dark:text-emerald-400 mt-0.5">Valid JSON</p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Recommendation panel */}
      {recommendation && (
        <div className="mb-6 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 text-sm">
          <div className="flex items-start gap-3">
            <svg className="w-5 h-5 text-[#ff6600] shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-gray-900 dark:text-gray-100 mb-0.5">
                {autoUsedJson ? (
                  <>
                    Recommendation: Raw JSON
                    <span className="ml-2 text-xs font-normal text-[#ff6600]">(Auto-mode selected raw JSON: payload too small for XRON compression overhead)</span>
                  </>
                ) : (
                  <>
                    Recommendation: Level {recommendation.recommendedLevel}
                    {!recommendation.willCompress && (
                      <span className="ml-2 text-xs font-normal text-gray-500 dark:text-gray-400">(compression skipped: payload too small)</span>
                    )}
                  </>
                )}
              </p>
              <p className="text-gray-600 dark:text-gray-300 mb-1">{recommendation.reason}</p>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Characteristics:{' '}
                {recommendation.characteristics.distinctSchemas} schema{recommendation.characteristics.distinctSchemas !== 1 ? 's' : ''} ·{' '}
                {recommendation.characteristics.dictionaryPotential} dictionary entr{recommendation.characteristics.dictionaryPotential !== 1 ? 'ies' : 'y'} ·{' '}
                {recommendation.characteristics.hasDeltaColumns ? 'delta columns detected' : 'no delta columns'} ·{' '}
                {recommendation.characteristics.jsonSize.toLocaleString()} chars
              </p>
              {recommendation.caveats.length > 0 && (
                <div className="mt-2">
                  <button
                    onClick={() => setShowCaveats(v => !v)}
                    className="text-xs text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200 underline underline-offset-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ff6600] rounded"
                    aria-expanded={showCaveats}
                    aria-controls="caveats-list"
                  >
                    {showCaveats ? 'Hide caveats' : `Show caveats (${recommendation.caveats.length})`}
                  </button>
                  {showCaveats && (
                    <ul id="caveats-list" className="mt-1.5 flex flex-col gap-1">
                      {recommendation.caveats.map((c: string, i: number) => (
                        <li key={i} className="text-xs text-gray-600 dark:text-gray-400 flex gap-1.5">
                          <span className="select-none shrink-0 text-[#ff6600]">!</span>
                          <span>{c}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
              <div className="mt-2">
                <button
                  onClick={() => setShowWhySmaller(v => !v)}
                  className="text-xs text-[#ff6600] hover:text-[#cc5200] underline underline-offset-2 transition-colors"
                >
                  {showWhySmaller ? 'Hide explanation' : 'Why is this smaller?'}
                </button>
                {showWhySmaller && (
                  <div className="mt-1.5 text-xs text-gray-600 dark:text-gray-300 bg-gray-50 dark:bg-gray-950 rounded-lg p-3 space-y-1 border border-gray-200 dark:border-gray-800">
                    <p><strong>XRON</strong> is strictly lossless: it keeps JSON values exact (including BigInt and null) through round-trip serialisation. This requires schema headers (@S, @D, @N) that add overhead on small payloads.</p>
                    <p><strong>TOON/TRON</strong> use lighter notation but lack dictionary encoding, delta compression, and type-aware encoding, so they fall behind on larger datasets.</p>
                    <p><strong>Auto mode</strong> guarantees &quot;never worse than JSON&quot;: if no XRON level beats raw JSON in BPE tokens, it returns JSON directly.</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Format toggles + controls row */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        {/* Format buttons */}
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Format selection">
          {ALL_FORMATS.map(fmt => (
            <button
              key={fmt}
              aria-pressed={activeFormats.includes(fmt)}
              onClick={() => toggleFormat(fmt)}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ff6600] ${
                activeFormats.includes(fmt)
                  ? 'bg-[#ff6600] border-[#ff6600] text-white shadow-sm'
                  : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:border-[#ff6600] hover:text-[#ff6600]'
              }`}
            >
              {FORMAT_LABELS[fmt]}
            </button>
          ))}
        </div>

        {/* Right-side controls */}
        <div className="flex items-center gap-4 flex-wrap">
          {/* Baseline selector */}
          <div className="flex items-center gap-2">
            <label htmlFor="baseline-select" className="text-xs text-gray-500 dark:text-gray-400 whitespace-nowrap">Baseline:</label>
            <select
              id="baseline-select"
              value={baseline}
              onChange={e => setBaseline(e.target.value as FormatId)}
              className="px-2 py-1 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
            >
              {ALL_FORMATS.map(fmt => (
                <option key={fmt} value={fmt}>{FORMAT_LABELS[fmt]}</option>
              ))}
            </select>
          </div>

          {/* Highlight tokens toggle */}
          <button
            aria-pressed={highlightTokens}
            onClick={() => setHighlightTokens(h => !h)}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 ${
              highlightTokens
                ? 'bg-amber-500/20 border-amber-500 text-amber-600 dark:text-amber-400'
                : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:border-amber-400'
            }`}
          >
            <span className={`w-2 h-2 rounded-full inline-block ${highlightTokens ? 'bg-amber-500' : 'bg-gray-400'}`} aria-hidden="true" />
            Highlight Tokens
          </button>
        </div>
      </div>

      {/* Format panels */}
      {activeFormats.length === 0 ? (
        <div className="text-center py-16 text-gray-400 dark:text-gray-600 text-sm">
          Select at least one format above to compare.
        </div>
      ) : (
        <div className="flex gap-4 overflow-x-auto pb-4 mb-8">
          {activeFormats.map(fmt => (
            <FormatPanel
              key={fmt}
              formatId={fmt}
              content={formatResults[fmt]?.content ?? ''}
              tokenCount={formatResults[fmt]?.tokens ?? 0}
              baselineTokens={baselineTokens}
              isBaseline={fmt === baseline}
              highlightTokens={highlightTokens}
              error={formatResults[fmt]?.error}
              roundTripError={formatResults[fmt]?.roundTrip}
              labelOverride={fmt === 'xron-auto' && autoUsedJson ? 'XRON Auto (JSON Fallback)' : undefined}
            />
          ))}
        </div>
      )}

      {/* XRON action buttons */}
      {activeFormats.length > 0 && data && (
        <div className="flex gap-3 mb-6">
          <button
            onClick={handleCopyXron}
            className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border border-[#ff6600] text-[#ff6600] hover:bg-[#ff6600] hover:text-white transition-colors"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
            </svg>
            {copiedXron ? 'Copied!' : 'Copy XRON'}
          </button>
          <button
            onClick={handleShareStats}
            className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:border-[#ff6600] hover:text-[#ff6600] transition-colors"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />
            </svg>
            {sharedStats ? 'Copied to clipboard!' : 'Share Stats'}
          </button>
        </div>
      )}

      {/* Token bar chart */}
      {activeFormats.length > 0 && (
        <TokenBar
          counts={tokenCounts}
          charCounts={charCounts}
          activeFormats={activeFormats}
          baselineFormat={baseline}
        />
      )}
    </main>
  )
}
