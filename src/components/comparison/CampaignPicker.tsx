'use client'

import { useState } from 'react'
import { currencyOf, formatMoney } from '@/lib/campaign-compare'
import { plainStatus, toneChip } from '@/lib/plain-language'
import type { InsightsCampaignOption } from '@/types/campaign-insights'
import { SideBadge } from './CompareTable'

const ALL = 'all'

interface CampaignPickerProps {
  side: 'A' | 'B'
  /** undefined while loading. */
  options: InsightsCampaignOption[] | undefined
  /** Keyed by accountKey; '' is the campaigns with no account recorded. */
  accounts: string[]
  accountKey: (id?: string) => string
  accountLabel: (id?: string) => string
  selectedId: string
  /** Used when the picked campaign is not in the list. */
  fallbackName?: string
  takenId: string
  onPick: (id: string) => void
}

export function CampaignPicker({
  side, options, accounts, accountKey, accountLabel, selectedId, fallbackName, takenId, onPick,
}: CampaignPickerProps) {
  const [changing, setChanging] = useState(false)
  const [picked, setPicked] = useState(false)
  const [account, setAccount] = useState(ALL)
  const [search, setSearch] = useState('')

  const title = side === 'A' ? 'First campaign' : 'Second campaign'
  const selected = options?.find((o) => o.campaignId === selectedId)
  const query = search.trim().toLowerCase()
  const visible = (options ?? []).filter(
    (o) => (account === ALL || accountKey(o.metaAccountId) === account) && o.name.toLowerCase().includes(query),
  )

  function close() {
    setPicked(true)
    setChanging(false)
  }

  return (
    <section className="card min-w-0 p-4" aria-label={title}>
      <div className="flex items-center gap-2">
        <SideBadge side={side} />
        <h2 className="section-title">{title}</h2>
      </div>

      {selectedId && !changing ? (
        <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="break-words text-sm font-semibold" style={{ color: 'var(--ink)' }}>
              {selected?.name ?? fallbackName ?? 'Selected campaign'}
            </p>
            {selected && <OptionFacts option={selected} accountLabel={accountLabel} />}
          </div>
          {/* Picking removes the focused list, so focus moves here instead of being lost. */}
          <button
            type="button"
            className="btn btn-ghost"
            autoFocus={picked}
            onClick={() => setChanging(true)}
            aria-label={`Change ${title.toLowerCase()}`}
          >
            Change
          </button>
        </div>
      ) : (
        <div className="mt-3 flex flex-col gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="micro-label min-w-0">
              Ad account
              <select className="input mt-1" value={account} onChange={(e) => setAccount(e.target.value)}>
                <option value={ALL}>All accounts</option>
                {accounts.map((id) => <option key={id} value={id}>{accountLabel(id)}</option>)}
              </select>
            </label>
            <label className="micro-label min-w-0">
              Search by name
              <input type="search" className="input mt-1" autoFocus={changing} value={search} onChange={(e) => setSearch(e.target.value)} />
            </label>
          </div>
          {!options ? (
            <div aria-busy="true">
              <span className="sr-only">Loading campaigns</span>
              <div className="skeleton h-14 w-full" />
              <div className="skeleton mt-2 h-14 w-full" />
            </div>
          ) : (
            <>
              <p className="explain" role="status">
                {visible.length > 0
                  ? `${visible.length} campaign${visible.length === 1 ? '' : 's'}`
                  : options.length === 0 ? 'No campaigns yet.' : 'No campaigns match. Try another account or name.'}
              </p>
              {visible.length > 0 && (
                <ul className="flex max-h-72 flex-col gap-1 overflow-y-auto p-1" aria-label={`Campaigns for ${title.toLowerCase()}`}>
                  {visible.map((o) => (
                    <li key={o.campaignId}>
                      <button
                        type="button"
                        className="w-full min-w-0 rounded-lg px-3 py-2 text-left enabled:hover:bg-[var(--accent-bg)] disabled:opacity-60"
                        style={{ border: `1px solid ${o.campaignId === selectedId ? 'var(--accent)' : 'var(--hairline-light)'}` }}
                        aria-pressed={o.campaignId === selectedId}
                        disabled={o.campaignId === takenId}
                        onClick={() => {
                          close()
                          onPick(o.campaignId)
                        }}
                      >
                        <span className="block break-words text-sm font-semibold" style={{ color: 'var(--ink)' }}>{o.name}</span>
                        <OptionFacts option={o} accountLabel={accountLabel} />
                        {o.campaignId === takenId && <span className="explain block">Already picked on the other side</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
          {selectedId && (
            <button type="button" className="btn btn-ghost self-start" onClick={close}>
              Keep current campaign
            </button>
          )}
        </div>
      )}
    </section>
  )
}

function OptionFacts({ option, accountLabel }: { option: InsightsCampaignOption; accountLabel: (id?: string) => string }) {
  const status = plainStatus('campaignStatus', option.status)
  return (
    <span className="explain mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className={`chip ${toneChip(status.tone)}`}>{status.label}</span>
      <span>{accountLabel(option.metaAccountId)}</span>
      <span className="tabular-nums">
        {option.spend ? `${formatMoney(option.spend, currencyOf(option.currency))} spent` : 'No spend recorded'}
      </span>
    </span>
  )
}
