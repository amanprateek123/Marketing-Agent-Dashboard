'use client'

import { useState } from 'react'
import { Loader2, Sparkles } from 'lucide-react'
import { SectionCard } from '@/components/brain/shared'
import { PlainErrorNote, plainFailure } from '@/components/campaign/PlainErrorNote'
import { serverMessage } from '@/components/performance-marketeer/shared'
import { compareCampaigns } from '@/lib/api'
import { errorDetail } from '@/lib/plain-language'
import type { InsightsCompareCoverage, InsightsCompareResult } from '@/types/campaign-insights'

interface AiComparisonProps {
  tenantId: string
  idA: string
  idB: string
  nameA: string
  nameB: string
}

/** Mount inside something keyed on both ids: a new pick then drops the old result and any late answer. */
export function AiComparison({ tenantId, idA, idB, nameA, nameB }: AiComparisonProps) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<InsightsCompareResult | null>(null)

  async function run() {
    setBusy(true)
    setError('')
    try {
      setResult(await compareCampaigns(tenantId, [idA, idB]))
    } catch (err) {
      setError(plainFailure(
        errorDetail(err).startsWith('503')
          ? "The AI isn't available right now. Try again in a few minutes."
          : "The AI couldn't compare these campaigns. Try again.",
        serverMessage(err),
      ))
    } finally {
      setBusy(false)
    }
  }

  const c = result?.comparison
  const partial = result
    ? [coverageText('A', result.coverage.a), coverageText('B', result.coverage.b)].filter(Boolean)
    : []

  return (
    <SectionCard
      title="AI comparison"
      description="Reads both campaigns, their ad sets and ads, and explains which did better and why. Each run costs money, so it only starts when you ask."
      action={!result && (
        <button type="button" className="btn btn-primary" onClick={() => void run()} disabled={busy}>
          {busy ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Sparkles size={14} aria-hidden="true" />}
          {busy ? 'Comparing…' : error ? 'Try again' : 'Compare with AI'}
        </button>
      )}
    >
      <div aria-live="polite" aria-busy={busy}>
        {busy ? (
          <p className="explain">Reading both campaigns. This usually takes about 10 seconds, and can take longer.</p>
        ) : error ? (
          <PlainErrorNote error={error} />
        ) : !c ? (
          <p className="explain">No AI comparison yet for these two campaigns.</p>
        ) : (
          <div className="flex flex-col gap-4 text-sm" style={{ color: 'var(--ink-2)' }}>
            <div>
              <span className={`chip ${c.winner === 'none' ? 'chip-neutral' : 'chip-good'} max-w-full`}>
                <span className="truncate">
                  {c.winner === 'a' ? `Stronger: A, ${nameA}` : c.winner === 'b' ? `Stronger: B, ${nameB}` : 'No clear winner'}
                </span>
              </span>
              <p className="mt-2 whitespace-pre-wrap break-words text-base font-semibold" style={{ color: 'var(--ink)' }}>{c.verdict}</p>
            </div>
            {([['Campaign', c.campaign], ['Ad sets', c.adSets], ['Creatives', c.creatives]] as const).map(([title, text]) => (
              <div key={title}>
                <h3 className="micro-label">{title}</h3>
                <p className="mt-1 whitespace-pre-wrap break-words">{text}</p>
              </div>
            ))}
            <TextList title="Next steps" items={c.nextSteps} />
            <TextList title="Keep in mind" items={result.caveats} />
            <TextList title="Not everything was read" items={partial} />
          </div>
        )}
      </div>
    </SectionCard>
  )
}

function TextList({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null
  return (
    <div>
      <h3 className="micro-label">{title}</h3>
      <ul className="mt-1 list-disc space-y-1 pl-5">
        {items.map((item, i) => <li key={i} className="whitespace-pre-wrap break-words">{item}</li>)}
      </ul>
    </div>
  )
}

function coverageText(side: 'A' | 'B', c: InsightsCompareCoverage): string {
  if (c.adSetsRead >= c.adSetsTotal && c.adsRead >= c.adsTotal) return ''
  return `Campaign ${side}: read ${c.adSetsRead} of ${c.adSetsTotal} ad sets and ${c.adsRead} of ${c.adsTotal} ads that spent money.`
}
