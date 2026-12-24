'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { ArrowLeftRight, Scale } from 'lucide-react'
import { PlainErrorNote, plainFailure } from '@/components/campaign/PlainErrorNote'
import { serverMessage } from '@/components/performance-marketeer/shared'
import { EmptyState } from '@/components/ui/EmptyState'
import { getCampaign, getInsightCampaigns, getMetaAccounts } from '@/lib/api'
import { currencyOf } from '@/lib/campaign-compare'
import { CampaignPicker } from './CampaignPicker'
import { ComparisonResults } from './ComparisonResults'

/** Loads whenever `load` changes; a late answer to an older `load` is ignored. */
function useLoad<T>(load: (() => Promise<T>) | null) {
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<{ load: unknown; attempt: number; data?: T; error?: string } | null>(null)
  useEffect(() => {
    if (!load) return
    let live = true
    load().then(
      (data) => { if (live) setState({ load, attempt, data }) },
      (err) => { if (live) setState({ load, attempt, error: plainFailure('Something went wrong on our side.', serverMessage(err)) }) },
    )
    return () => { live = false }
  }, [load, attempt])
  const current = state?.load === load && state?.attempt === attempt ? state : null
  return { data: current?.data, error: current?.error, retry: () => setAttempt((n) => n + 1) }
}

// The id goes into an API path, so anything in the URL that is not a campaign id is dropped.
const campaignIdFrom = (value: string | null) => (value && /^[a-f0-9]{24}$/i.test(value) ? value : '')

const accountKey = (id?: string) => (id ?? '').replace(/^act_/, '')

export function Comparison({ tenantId }: { tenantId: string }) {
  const searchParams = useSearchParams()
  const a = campaignIdFrom(searchParams.get('a'))
  const rawB = campaignIdFrom(searchParams.get('b'))
  const b = rawB === a ? '' : rawB

  const options = useLoad(useCallback(() => getInsightCampaigns(tenantId), [tenantId]))
  // Names only: this fails when Meta is not connected, and the account id is shown instead.
  const metaAccounts = useLoad(useCallback(() => getMetaAccounts(tenantId, true), [tenantId]))
  const first = useLoad(useMemo(() => (a ? () => getCampaign(tenantId, a) : null), [tenantId, a]))
  const second = useLoad(useMemo(() => (b ? () => getCampaign(tenantId, b) : null), [tenantId, b]))

  const accountLabel = (id?: string) => {
    const key = accountKey(id)
    if (!key) return 'Unknown account'
    return metaAccounts.data?.accounts.find((acc) => accountKey(acc.id) === key)?.name || key
  }
  // Unknown ('') sorts last.
  const accounts = [...new Set((options.data ?? []).map((o) => accountKey(o.metaAccountId)))]
    .sort((x, y) => Number(!x) - Number(!y))

  function setPicks(nextA: string, nextB: string) {
    const qs = new URLSearchParams()
    if (nextA) qs.set('a', nextA)
    if (nextB) qs.set('b', nextB)
    window.history.replaceState(null, '', `?${qs}`)
  }

  const listCurrency = (id: string) => options.data?.find((o) => o.campaignId === id)?.currency
  const picker = { options: options.data, accounts, accountKey, accountLabel }

  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-5 px-4 py-5 sm:px-6 lg:px-8 lg:py-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="page-title">Comparison</h1>
          <p className="page-subtitle">Pick any two campaigns, from any ad account, and see them side by side down to each ad.</p>
        </div>
        <button type="button" className="btn btn-ghost self-start" disabled={!a || !b} onClick={() => setPicks(b, a)}>
          <ArrowLeftRight size={14} aria-hidden="true" />
          Swap sides
        </button>
      </header>

      {options.error ? (
        <LoadFailure error={options.error} what="the campaign list" onRetry={options.retry} />
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <CampaignPicker {...picker} side="A" selectedId={a} takenId={b} fallbackName={first.data?.name} onPick={(id) => setPicks(id, b)} />
          <CampaignPicker {...picker} side="B" selectedId={b} takenId={a} fallbackName={second.data?.name} onPick={(id) => setPicks(a, id)} />
        </div>
      )}

      {first.error && <LoadFailure error={first.error} what="the first campaign" onRetry={first.retry} />}
      {second.error && <LoadFailure error={second.error} what="the second campaign" onRetry={second.retry} />}

      {!a || !b ? (
        <div className="card">
          <EmptyState icon={Scale} title="Pick two campaigns to compare" subtitle="Their figures, ad sets and ads will show here side by side." />
        </div>
      ) : first.data && second.data ? (
        // Remounting on a new pair resets the ad set, ad and AI state together.
        <ComparisonResults
          key={`${a}-${b}`}
          tenantId={tenantId}
          a={first.data}
          b={second.data}
          currencyA={currencyOf(first.data.metricsCurrency, listCurrency(a))}
          currencyB={currencyOf(second.data.metricsCurrency, listCurrency(b))}
          accountLabel={accountLabel}
        />
      ) : !first.error && !second.error ? (
        <div className="card p-5" role="status" aria-busy="true">
          <span className="sr-only">Loading both campaigns</span>
          <div className="skeleton h-4 w-40" />
          <div className="skeleton mt-4 h-40 w-full" />
        </div>
      ) : null}
    </div>
  )
}

function LoadFailure({ error, what, onRetry }: { error: string; what: string; onRetry: () => void }) {
  return (
    <div role="alert" className="card flex flex-wrap items-center justify-between gap-3 p-4">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold" style={{ color: 'var(--ink)' }}>We couldn&apos;t load {what}</p>
        <PlainErrorNote error={error} className="mt-1" />
      </div>
      <button type="button" className="btn btn-ghost" onClick={onRetry}>Try again</button>
    </div>
  )
}
