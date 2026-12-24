'use client'

import { useState } from 'react'
import { Image as ImageIcon, Scale } from 'lucide-react'
import { SectionCard } from '@/components/brain/shared'
import { EmptyState } from '@/components/ui/EmptyState'
import { useAdThumbnail } from '@/lib/ad-thumbnail'
import {
  actionGroups, adSetMetrics, adSetSetup, adSetup, campaignMetrics, campaignSetup, formatMoney, lastWeekGroup, metricGroups,
  rankingGroup, readMetric, runDates,
} from '@/lib/campaign-compare'
import { formatWhen, humanise, plainStatus } from '@/lib/plain-language'
import type { Campaign, CampaignAd, CampaignAdSet } from '@/types'
import { AiComparison } from './AiComparison'
import { ComparisonChat } from './ComparisonChat'
import { AllActions, CompareTable, SideBadge } from './CompareTable'

interface ComparisonResultsProps {
  tenantId: string
  a: Campaign
  b: Campaign
  currencyA: string
  currencyB: string
  accountLabel: (id?: string) => string
}

export function ComparisonResults({ tenantId, a, b, currencyA, currencyB, accountLabel }: ComparisonResultsProps) {
  const nameA = a.name || 'Untitled campaign'
  const nameB = b.name || 'Untitled campaign'
  const money = { currencyA, currencyB }

  const totalsA = campaignMetrics(a)
  const totalsB = campaignMetrics(b)

  const setsA = a.metaAdSets ?? []
  const setsB = b.metaAdSets ?? []
  const [setA, pickSetA] = useState(() => topSpender(setsA))
  const [setB, pickSetB] = useState(() => topSpender(setsB))
  const firstSet = setsA[setA]
  const secondSet = setsB[setB]
  const setTotalsA = adSetMetrics(firstSet)
  const setTotalsB = adSetMetrics(secondSet)

  const adsA = adsOf(setsA)
  const adsB = adsOf(setsB)
  const [adA, pickAdA] = useState(() => topSpender(adsA.map((x) => x.ad)))
  const [adB, pickAdB] = useState(() => topSpender(adsB.map((x) => x.ad)))
  const firstAd = adsA[adA]?.ad
  const secondAd = adsB[adB]?.ad

  return (
    <>
      <Notes a={a} b={b} {...money} />
      <AiComparison tenantId={tenantId} idA={a._id} idB={b._id} nameA={nameA} nameB={nameB} />
      <ComparisonChat tenantId={tenantId} idA={a._id} idB={b._id} nameA={nameA} nameB={nameB} />

      <SectionCard title="Campaign" description="Lifetime totals for each campaign." padded={false}>
        <CompareTable
          label="Campaign comparison"
          nameA={nameA}
          nameB={nameB}
          {...money}
          groups={[campaignSetup(a, b, accountLabel), ...metricGroups(totalsA, totalsB)]}
        />
        <AllActions label="All campaign actions" nameA={nameA} nameB={nameB} {...money} groups={actionGroups(a, b)} />
      </SectionCard>

      <SectionCard
        title="Ad sets"
        description="Choose one ad set from each campaign. The highest spender is picked first."
        padded={false}
      >
        {setsA.length === 0 && setsB.length === 0 ? (
          <EmptyState icon={Scale} title="No ad sets recorded" subtitle="Neither campaign has ad sets from Meta yet." />
        ) : (
          <>
            <div className="grid gap-3 p-4 sm:grid-cols-2">
              <AdSetSelect side="A" adSets={setsA} currency={currencyA} value={setA} onChange={pickSetA} />
              <AdSetSelect side="B" adSets={setsB} currency={currencyB} value={setB} onChange={pickSetB} />
            </div>
            <CompareTable
              label="Ad set comparison"
              nameA={firstSet?.name || 'No ad set'}
              nameB={secondSet?.name || 'No ad set'}
              {...money}
              groups={[
                adSetSetup(firstSet, secondSet),
                ...metricGroups(setTotalsA, setTotalsB),
                ...rankingGroup(firstSet, secondSet),
              ]}
            />
            <AllActions
              label="All ad set actions"
              nameA={firstSet?.name || 'No ad set'}
              nameB={secondSet?.name || 'No ad set'}
              {...money}
              groups={actionGroups(firstSet, secondSet)}
            />
          </>
        )}
      </SectionCard>

      <SectionCard
        title="Creatives"
        description="Choose one ad from each campaign. The highest spender is picked first."
        padded={false}
      >
        {adsA.length === 0 && adsB.length === 0 ? (
          <EmptyState icon={ImageIcon} title="No ads recorded" subtitle="Neither campaign has ads from Meta yet." />
        ) : (
          <>
            <div className="grid gap-4 p-4 sm:grid-cols-2">
              <div className="min-w-0">
                <AdSelect side="A" ads={adsA} currency={currencyA} value={adA} onChange={pickAdA} />
                <Creative ad={firstAd} campaignId={a._id} />
              </div>
              <div className="min-w-0">
                <AdSelect side="B" ads={adsB} currency={currencyB} value={adB} onChange={pickAdB} />
                <Creative ad={secondAd} campaignId={b._id} />
              </div>
            </div>
            <CompareTable
              label="Ad comparison"
              nameA={firstAd?.name || 'No ad'}
              nameB={secondAd?.name || 'No ad'}
              {...money}
              groups={[
                adSetup(firstAd, secondAd),
                ...metricGroups(firstAd, secondAd),
                ...lastWeekGroup(firstAd, secondAd),
                ...rankingGroup(firstAd, secondAd),
              ]}
            />
            <AllActions
              label="All ad actions"
              nameA={firstAd?.name || 'No ad'}
              nameB={secondAd?.name || 'No ad'}
              {...money}
              groups={actionGroups(firstAd, secondAd)}
            />
          </>
        )}
      </SectionCard>
    </>
  )
}

function Notes({ a, b, currencyA, currencyB }: { a: Campaign; b: Campaign; currencyA: string; currencyB: string }) {
  const runA = runDates(a)
  const runB = runDates(b)
  const goalA = plainStatus('objective', a.objective).label
  const goalB = plainStatus('objective', b.objective).label
  const dates = (run: typeof runA) => `${formatWhen(run.start)} to ${formatWhen(run.end)}`
  return (
    <div className="card-inset flex flex-col gap-2 p-4 text-sm" style={{ color: 'var(--ink-2)' }}>
      <p>Figures are lifetime totals, not the same date range. A: {dates(runA)}. B: {dates(runB)}.</p>
      {runA.days != null && runB.days != null && runA.days !== runB.days && (
        <p>
          <strong>They ran for different lengths of time</strong> ({runA.days} and {runB.days} days), so compare rates and costs per result rather than totals.
        </p>
      )}
      {goalA !== goalB && (
        <p>
          <strong>They have different goals</strong> (A: {goalA}, B: {goalB}), so a &ldquo;result&rdquo; may not mean the same thing on each side.
        </p>
      )}
      {currencyA !== currencyB && (
        <p>
          <strong>They use different currencies</strong> (A: {currencyA}, B: {currencyB}), so money figures are shown but not compared.
        </p>
      )}
      <p style={{ color: 'var(--ink-3)' }}>
        A dash means the figure was not recorded. &ldquo;Estimate&rdquo; means sales value is results times a set price, not what Meta reported.
        &ldquo;Unproven&rdquo; means we can&apos;t tell where the sales value came from. Where Meta&apos;s own total is missing, video figures and
        outbound clicks are added up from the ads, and left out when some of those ads are missing.
      </p>
    </div>
  )
}

type AdInSet = { ad: CampaignAd; adSet: CampaignAdSet }

const adsOf = (adSets: CampaignAdSet[]): AdInSet[] =>
  adSets.flatMap((adSet) => (adSet.ads ?? []).map((ad) => ({ ad, adSet })))

function topSpender(items: Array<CampaignAdSet | CampaignAd>): number {
  return items.reduce((top, item, i) => ((item.spend ?? 0) > (items[top].spend ?? 0) ? i : top), 0)
}

function optionLabel(item: CampaignAdSet | CampaignAd, currency: string): string {
  const spend = readMetric(item, 'spend')
  return `${item.name || 'Untitled'} · ${spend == null ? 'no spend recorded' : `${formatMoney(spend, currency)} spent`}`
}

interface SelectProps {
  side: 'A' | 'B'
  currency: string
  value: number
  onChange: (index: number) => void
}

function AdSetSelect({ side, adSets, currency, value, onChange }: SelectProps & { adSets: CampaignAdSet[] }) {
  return (
    <label className="micro-label block min-w-0">
      <span className="flex items-center gap-2"><SideBadge side={side} /> Ad set</span>
      <select className="input mt-1" value={value} disabled={adSets.length === 0} onChange={(e) => onChange(Number(e.target.value))}>
        {adSets.length === 0 && <option value={0}>No ad sets recorded</option>}
        {adSets.map((s, i) => <option key={i} value={i}>{optionLabel(s, currency)}</option>)}
      </select>
    </label>
  )
}

function AdSelect({ side, ads, currency, value, onChange }: SelectProps & { ads: AdInSet[] }) {
  const adSets = [...new Set(ads.map((x) => x.adSet))]
  return (
    <label className="micro-label block min-w-0">
      <span className="flex items-center gap-2"><SideBadge side={side} /> Ad</span>
      <select className="input mt-1" value={value} disabled={ads.length === 0} onChange={(e) => onChange(Number(e.target.value))}>
        {ads.length === 0 && <option value={0}>No ads recorded</option>}
        {adSets.map((adSet, g) => (
          <optgroup key={g} label={adSet.name || 'Untitled ad set'}>
            {ads.map((x, i) => x.adSet === adSet && <option key={i} value={i}>{optionLabel(x.ad, currency)}</option>)}
          </optgroup>
        ))}
      </select>
    </label>
  )
}

function Creative({ ad, campaignId }: { ad?: CampaignAd; campaignId: string }) {
  const { src, onError } = useAdThumbnail(ad?.id, ad?.thumbnailUrl, campaignId)
  if (!ad) return null
  const facts = [
    ['Title', ad.creativeTitle],
    ['Text', ad.creativeBody],
    ['Button', humanise(ad.creativeCta)],
    ['Format', humanise(ad.format)],
    ['Opening style', humanise(ad.hookStyle)],
  ]
  return (
    <div className="card-inset mt-3 p-3">
      <div className="flex h-48 items-center justify-center overflow-hidden rounded-lg" style={{ background: 'var(--muted)' }}>
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt={`Preview of ${ad.name || 'this ad'}`} className="h-full w-full object-contain" onError={onError} />
        ) : (
          <span className="explain flex items-center gap-2"><ImageIcon size={16} aria-hidden="true" /> No preview available</span>
        )}
      </div>
      <dl className="mt-3 flex flex-col gap-2 text-sm">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt className="micro-label">{label}</dt>
            <dd className="whitespace-pre-wrap break-words" style={{ color: 'var(--ink-2)' }}>{value || '—'}</dd>
          </div>
        ))}
      </dl>
      {ad.isDynamicCreative && <p className="explain mt-2">Meta mixes several versions of this ad, so there may be no single title or text.</p>}
    </div>
  )
}
