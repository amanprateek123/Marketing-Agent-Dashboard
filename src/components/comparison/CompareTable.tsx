import { Check } from 'lucide-react'
import { compareRow, formatCell, type CompareGroup } from '@/lib/campaign-compare'

export function SideBadge({ side }: { side: 'A' | 'B' }) {
  return (
    <span
      className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-xs font-bold"
      style={{ background: 'var(--accent-bg)', color: 'var(--accent-strong)', border: '1px solid var(--accent-border)' }}
    >
      {side}
    </span>
  )
}

interface CompareTableProps {
  label: string
  nameA: string
  nameB: string
  currencyA: string
  currencyB: string
  groups: CompareGroup[]
}

export function CompareTable({ label, nameA, nameB, currencyA, currencyB, groups }: CompareTableProps) {
  return (
    // A scroll box traps a sticky header, so from sm up the table fits its card instead of scrolling sideways.
    <div className="relative max-w-full overflow-x-auto overscroll-x-contain sm:overflow-visible focus-visible:outline-2 focus-visible:outline-[var(--accent)]" role="region" aria-label={label} tabIndex={0}>
    <table className="data-table compare-table min-w-max sm:min-w-0 sm:table-fixed">
      <thead className="z-10 shadow-[0_1px_0_var(--hairline)] top-0 max-[900px]:top-[var(--mobile-header-height)] sm:sticky">
        <tr>
          <th scope="col">Metric</th>
          {([['A', nameA], ['B', nameB]] as const).map(([side, name]) => (
            <th scope="col" key={side}>
              <span className="flex max-w-[84px] sm:max-w-full items-center gap-2" title={name}>
                <SideBadge side={side} />
                <span className="truncate">{name}</span>
              </span>
            </th>
          ))}
          <th scope="col">
            Difference<span className="block font-normal">B against A</span>
          </th>
        </tr>
      </thead>
      {groups.map((group) => (
        <tbody key={group.title}>
          <tr>
            <th scope="rowgroup" colSpan={4} style={{ background: 'var(--surface-warm)', color: 'var(--ink-2)' }}>
              {group.title}
            </th>
          </tr>
          {group.rows.map((row, i) => {
            const { difference, winner } = compareRow(row, currencyA, currencyB)
            const cells = [
              { side: 'a', text: formatCell(row, row.a, currencyA), note: row.noteA },
              { side: 'b', text: formatCell(row, row.b, currencyB), note: row.noteB },
            ]
            return (
              <tr key={i}>
                <th scope="row" style={{ borderTop: '1px solid var(--hairline-light)' }}>
                  <span className="block max-w-[84px] whitespace-normal sm:max-w-full">{row.label}</span>
                </th>
                {cells.map(({ side, text, note }) => (
                  <td key={side} className="tabular-nums">
                    <span className="flex max-w-[84px] sm:max-w-full flex-wrap whitespace-normal items-center gap-2">
                      <span className="min-w-0 break-words">{text}</span>
                      {winner === side && (
                        <span className="chip chip-good">
                          <Check size={12} aria-hidden="true" />
                          Better
                        </span>
                      )}
                      {note && <span className="chip chip-warn">{note}</span>}
                    </span>
                  </td>
                ))}
                <td className="tabular-nums" style={{ color: 'var(--ink-3)' }}>{difference}</td>
              </tr>
            )
          })}
        </tbody>
      ))}
    </table>
    </div>
  )
}

/** Closed by default: Meta reports the same event under several names, so this list is long. */
export function AllActions(props: CompareTableProps) {
  if (props.groups.length === 0) return null
  return (
    <details style={{ borderTop: '1px solid var(--hairline-light)' }}>
      <summary className="cursor-pointer p-4 text-sm font-semibold" style={{ color: 'var(--ink)' }}>
        Every action Meta recorded ({props.groups[0].rows.length})
      </summary>
      <p className="explain px-4 pb-3">
        Meta counts the same event under several names, such as website pixel and all channels. Don&apos;t add them together.
      </p>
      <CompareTable {...props} />
    </details>
  )
}
