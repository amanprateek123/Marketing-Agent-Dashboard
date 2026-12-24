import type { Campaign, CampaignAd, CampaignAdSet, MetricEvidence } from '@/types'
import { formatInr, formatWhen, humanise, plainStatus, type PlainDomain } from '@/lib/plain-language'

// ── Reading a stored metric ──────────────────────────────────────────────────

type MetricKey =
  | 'spend' | 'revenue' | 'rawMetaActionValueGross' | 'roas' | 'cpa' | 'aov' | 'cpc' | 'cpm'
  | 'impressions' | 'reach' | 'frequency'
  | 'clicks' | 'ctr' | 'inlineLinkClicks' | 'linkCtr' | 'outboundClicks'
  | 'landingPageView' | 'addToCart' | 'initiateCheckout' | 'conversions' | 'cvr'
  | 'video3s' | 'hookRate' | 'thruplay' | 'holdRate'
  | 'videoP25' | 'videoP50' | 'videoP75' | 'videoP100'
  | 'videoP25Pct' | 'videoP50Pct' | 'videoP75Pct' | 'videoP100Pct'
  | 'uniqueClicks' | 'uniqueCtr' | 'costPerUniqueClick'
  | 'uniqueLinkClicks' | 'uniqueLinkCtr' | 'costPerUniqueLinkClick'
  | 'uniqueOutboundClicks' | 'uniqueOutboundCtr' | 'costPerUniqueOutboundClick'
  | 'videoAvgSeconds' | 'video30s' | 'video30sPct' | 'videoP95' | 'videoP95Pct'
  | 'costPerReach' | 'costPerLinkClick' | 'costPerOutboundClick' | 'outboundCtr'
  | 'costPerPageView' | 'costPerCart' | 'costPerCheckout' | 'costPerThruplay'
  | 'pageRate' | 'cartRate' | 'checkoutRate'

export type MetricSource = MetricEvidence & { format?: string } & { [K in MetricKey]?: number | null }

// Not stored at every level, so always worked out with the backend's own formula.
const RATIOS: Partial<Record<MetricKey, [top: MetricKey, bottom: MetricKey, scale: number]>> = {
  cpa: ['spend', 'conversions', 1],
  aov: ['revenue', 'conversions', 1],
  cvr: ['conversions', 'clicks', 100],
  linkCtr: ['inlineLinkClicks', 'impressions', 100],
  outboundCtr: ['outboundClicks', 'impressions', 100],
  costPerReach: ['spend', 'reach', 1000],
  costPerLinkClick: ['spend', 'inlineLinkClicks', 1],
  costPerOutboundClick: ['spend', 'outboundClicks', 1],
  uniqueCtr: ['uniqueClicks', 'reach', 100],
  uniqueLinkCtr: ['uniqueLinkClicks', 'reach', 100],
  uniqueOutboundCtr: ['uniqueOutboundClicks', 'reach', 100],
  costPerUniqueClick: ['spend', 'uniqueClicks', 1],
  costPerUniqueLinkClick: ['spend', 'uniqueLinkClicks', 1],
  costPerUniqueOutboundClick: ['spend', 'uniqueOutboundClicks', 1],
  costPerPageView: ['spend', 'landingPageView', 1],
  costPerCart: ['spend', 'addToCart', 1],
  costPerCheckout: ['spend', 'initiateCheckout', 1],
  costPerThruplay: ['spend', 'thruplay', 1],
  pageRate: ['landingPageView', 'inlineLinkClicks', 100],
  cartRate: ['addToCart', 'landingPageView', 100],
  checkoutRate: ['initiateCheckout', 'addToCart', 100],
  hookRate: ['video3s', 'impressions', 100],
  holdRate: ['thruplay', 'video3s', 100],
  videoP25Pct: ['videoP25', 'impressions', 100],
  videoP50Pct: ['videoP50', 'impressions', 100],
  videoP75Pct: ['videoP75', 'impressions', 100],
  videoP95Pct: ['videoP95', 'impressions', 100],
  videoP100Pct: ['videoP100', 'impressions', 100],
  video30sPct: ['video30s', 'impressions', 100],
}

// The backend writes 0 for these when Meta returned nothing, and a true 0 is not possible or not useful.
const NEVER_ZERO: MetricKey[] = ['cpc', 'cpm', 'reach', 'frequency']

const positive = (n: number | null | undefined) => typeof n === 'number' && n > 0
const isVideoMetric = (key: MetricKey) => /^(video|thruplay|hookRate|holdRate)/.test(key)

function zeroIsReal(e: MetricSource, key: MetricKey): boolean {
  if (e.metricsState === 'missing' || !positive(e.impressions) || NEVER_ZERO.includes(key)) return false
  if (key === 'revenue') return !!e.revenueBasis && e.revenueBasis !== 'unknown'
  if (key === 'roas') return positive(e.spend) && zeroIsReal(e, 'revenue')
  // Ad sets store 0 for every video metric when they hold no video.
  if (isVideoMetric(key)) return positive(e.video3s) || positive(e.thruplay) || positive(e.videoP25)
  return true
}

/** The stored figure, or null when it was never recorded. */
export function readMetric(e: MetricSource | undefined, key: MetricKey): number | null {
  if (!e || (isVideoMetric(key) && e.format === 'image')) return null
  const ratio = RATIOS[key]
  if (ratio) {
    const top = readMetric(e, ratio[0])
    const bottom = readMetric(e, ratio[1])
    return top != null && bottom ? (top / bottom) * ratio[2] : null
  }
  const value = e[key]
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  return value !== 0 || zeroIsReal(e, key) ? value : null
}

// Same action names, in the same order, as the backend uses for ad sets and ads.
const FROM_ACTIONS: Partial<Record<MetricKey, string[]>> = {
  inlineLinkClicks: ['link_click'],
  landingPageView: ['landing_page_view', 'omni_landing_page_view'],
  addToCart: ['add_to_cart', 'omni_add_to_cart'],
  initiateCheckout: ['initiate_checkout', 'omni_initiated_checkout'],
}

const ADDED_UP: MetricKey[] = [
  'outboundClicks', 'video3s', 'thruplay', 'videoP25', 'videoP50', 'videoP75', 'videoP100',
]

/** Fills counts stored only as raw actions, or only on the level below. */
function fillGaps(e: MetricSource, children: MetricSource[]): MetricSource {
  const filled = { ...e }
  const counts = e.goalResultInputs?.actionCounts
  if (counts) {
    for (const [key, types] of Object.entries(FROM_ACTIONS) as Array<[MetricKey, string[]]>) {
      const type = types.find((t) => t in counts)
      filled[key] ??= type ? counts[type] : 0
    }
  }
  const sum = (key: MetricKey) => children.reduce((total, child) => total + (child[key] ?? 0), 0)
  // Deleted ads are missing below, so a sum counts only when it explains nearly all the views.
  const views = e.impressions ?? 0
  if (views > 0 && Math.abs(sum('impressions') - views) <= views * 0.01) {
    for (const key of ADDED_UP) {
      if (children.some((child) => child[key] != null)) filled[key] ??= sum(key)
    }
  }
  return filled
}

export const adSetMetrics = (s?: CampaignAdSet): MetricSource | undefined => s && fillGaps(s, s.ads ?? [])

export const campaignMetrics = (c: Campaign): MetricSource =>
  fillGaps(c, (c.metaAdSets ?? []).map((s) => fillGaps(s, s.ads ?? [])))

// ── Rows ─────────────────────────────────────────────────────────────────────

type Format = 'text' | 'money' | 'count' | 'percent' | 'ratio' | 'decimal'
type CellValue = string | number | null

export interface CompareRow {
  label: string
  a: CellValue
  b: CellValue
  format: Format
  decimals?: number
  /** Set only on efficiency metrics: a bigger total is not a better one. */
  better?: 'higher' | 'lower'
  /** How far the figure can be trusted, shown beside it. */
  noteA?: string
  noteB?: string
}

export interface CompareGroup {
  title: string
  rows: CompareRow[]
}

type Metric = [key: MetricKey, label: string, format: Format, better?: CompareRow['better'], decimals?: number]

const METRIC_GROUPS: Array<{ title: string; metrics: Metric[] }> = [
  {
    title: 'Money',
    metrics: [
      ['spend', 'Spend', 'money'],
      ['revenue', 'Sales value', 'money'],
      ['rawMetaActionValueGross', 'Sales value from Meta, before refunds', 'money'],
      ['roas', 'ROAS (sales value ÷ spend)', 'ratio', 'higher'],
      ['cpa', 'CPA (cost per result)', 'money', 'lower', 2],
      ['aov', 'AOV (average order value)', 'money', undefined, 2],
    ],
  },
  {
    title: 'Delivery',
    metrics: [
      ['impressions', 'Impressions (views)', 'count'],
      ['reach', 'Reach (people)', 'count'],
      ['frequency', 'Frequency (times each person saw it)', 'decimal'],
      ['cpm', 'CPM (cost per 1,000 views)', 'money', 'lower', 2],
      ['costPerReach', 'Cost per 1,000 people reached', 'money', 'lower', 2],
    ],
  },
  {
    title: 'Clicks',
    metrics: [
      ['clicks', 'All clicks', 'count'],
      ['ctr', 'CTR (all clicks ÷ views)', 'percent', 'higher'],
      ['cpc', 'CPC (cost per click)', 'money', 'lower', 2],
      ['inlineLinkClicks', 'Link clicks', 'count'],
      ['linkCtr', 'Link CTR', 'percent', 'higher'],
      ['costPerLinkClick', 'Cost per link click', 'money', 'lower', 2],
      ['outboundClicks', 'Outbound clicks (left Meta)', 'count'],
      ['outboundCtr', 'Outbound CTR', 'percent', 'higher'],
      ['costPerOutboundClick', 'Cost per outbound click', 'money', 'lower', 2],
      ['uniqueClicks', 'Unique clicks (people who clicked)', 'count'],
      ['uniqueCtr', 'Unique CTR (people who clicked ÷ reach)', 'percent', 'higher'],
      ['costPerUniqueClick', 'Cost per unique click', 'money', 'lower', 2],
      ['uniqueLinkClicks', 'Unique link clicks', 'count'],
      ['uniqueLinkCtr', 'Unique link CTR', 'percent', 'higher'],
      ['costPerUniqueLinkClick', 'Cost per unique link click', 'money', 'lower', 2],
      ['uniqueOutboundClicks', 'Unique outbound clicks', 'count'],
      ['uniqueOutboundCtr', 'Unique outbound CTR', 'percent', 'higher'],
      ['costPerUniqueOutboundClick', 'Cost per unique outbound click', 'money', 'lower', 2],
    ],
  },
  {
    title: 'Funnel',
    metrics: [
      ['landingPageView', 'Landing page views', 'count'],
      ['pageRate', 'Link clicks that reached the page', 'percent', 'higher'],
      ['costPerPageView', 'Cost per landing page view', 'money', 'lower', 2],
      ['addToCart', 'Added to cart', 'count'],
      ['cartRate', 'Page views that added to cart', 'percent', 'higher'],
      ['costPerCart', 'Cost per add to cart', 'money', 'lower', 2],
      ['initiateCheckout', 'Started checkout', 'count'],
      ['checkoutRate', 'Carts that started checkout', 'percent', 'higher'],
      ['costPerCheckout', 'Cost per checkout started', 'money', 'lower', 2],
      ['conversions', 'Results', 'count'],
      ['cvr', 'CVR (clicks that became results)', 'percent', 'higher'],
    ],
  },
  {
    title: 'Video',
    metrics: [
      ['video3s', 'Video plays', 'count'],
      ['hookRate', 'Hook rate (plays ÷ views)', 'percent', 'higher'],
      ['thruplay', 'ThruPlays (to the end or 15 seconds)', 'count'],
      ['costPerThruplay', 'Cost per ThruPlay', 'money', 'lower', 2],
      ['holdRate', 'Hold rate (ThruPlays ÷ plays)', 'percent', 'higher'],
      ['videoAvgSeconds', 'Average watch time (seconds)', 'count', 'higher'],
      ['video30s', 'Watched 30 seconds, or to the end', 'count'],
      ['video30sPct', 'Watched 30 seconds, share of views', 'percent', 'higher'],
      ['videoP25', 'Watched 25%', 'count'],
      ['videoP25Pct', 'Watched 25%, share of views', 'percent', 'higher'],
      ['videoP50', 'Watched 50%', 'count'],
      ['videoP50Pct', 'Watched 50%, share of views', 'percent', 'higher'],
      ['videoP75', 'Watched 75%', 'count'],
      ['videoP75Pct', 'Watched 75%, share of views', 'percent', 'higher'],
      ['videoP95', 'Watched 95%', 'count'],
      ['videoP95Pct', 'Watched 95%, share of views', 'percent', 'higher'],
      ['videoP100', 'Watched all of it', 'count'],
      ['videoP100Pct', 'Watched all of it, share of views', 'percent', 'higher'],
    ],
  },
]

const LAST_7_DAYS: MetricKey[] = ['spend', 'revenue', 'cpa', 'impressions', 'clicks', 'ctr', 'conversions']

function revenueNote(e: MetricSource | undefined, key: MetricKey): string | undefined {
  if (!['revenue', 'roas', 'aov'].includes(key) || readMetric(e, key) == null) return undefined
  if (e?.revenueBasis === 'configured_conversion_value') return 'Estimate'
  return !e?.revenueBasis || e.revenueBasis === 'unknown' ? 'Unproven' : undefined
}

function metricRows(metrics: Metric[], a?: MetricSource, b?: MetricSource): CompareRow[] {
  return metrics.map(([key, label, format, better, decimals]) => ({
    label, format, better, decimals,
    a: readMetric(a, key), b: readMetric(b, key),
    noteA: revenueNote(a, key), noteB: revenueNote(b, key),
  }))
}

const hasValue = (g: CompareGroup) => g.rows.some((r) => r.a != null || r.b != null)

export function metricGroups(a?: MetricSource, b?: MetricSource): CompareGroup[] {
  return METRIC_GROUPS
    .map(({ title, metrics }) => ({ title, rows: metricRows(metrics, a, b) }))
    .filter((g) => g.title !== 'Video' || hasValue(g))
}

const ACTION_SOURCES: Array<[prefix: string, source: string]> = [
  ['offsite_conversion.fb_pixel_', 'website pixel'],
  ['app_custom_event.fb_mobile_', 'app'],
  ['onsite_web_app_', 'on Meta, web and app'],
  ['onsite_web_', 'on Meta, web'],
  ['onsite_app_', 'on Meta, app'],
  ['onsite_conversion.', 'on Meta'],
  ['omni_', 'all channels'],
]

function actionLabel(type: string): string {
  const custom = /^offsite_conversion\.custom\.(\d+)$/.exec(type)
  if (custom) return `Custom conversion ${custom[1]}`
  const match = ACTION_SOURCES.find(([prefix]) => type.startsWith(prefix))
  return match ? `${humanise(type.slice(match[0].length))} (${match[1]})` : humanise(type)
}

/** Every action type Meta reported for either side: how many, the cost of each, and their value. */
export function actionGroups(a?: MetricSource, b?: MetricSource): CompareGroup[] {
  const countOf = (e: MetricSource | undefined, type: string) => {
    const counts = e?.goalResultInputs?.actionCounts
    // Meta leaves out an action that never happened.
    return counts ? counts[type] ?? 0 : null
  }
  const costOf = (e: MetricSource | undefined, type: string) => {
    const count = countOf(e, type)
    const spend = readMetric(e, 'spend')
    return count && spend != null ? spend / count : null
  }
  const valueOf = (e: MetricSource | undefined, type: string) => e?.goalResultInputs?.actionValuesGross?.[type] ?? null
  const typesIn = (key: 'actionCounts' | 'actionValuesGross') =>
    [...new Set([a, b].flatMap((e) => Object.keys(e?.goalResultInputs?.[key] ?? {})))]
  const types = typesIn('actionCounts')
    .sort((x, y) => Math.max(countOf(a, y) ?? 0, countOf(b, y) ?? 0) - Math.max(countOf(a, x) ?? 0, countOf(b, x) ?? 0))
  return [
    { title: 'How many', rows: types.map((t): CompareRow => ({ label: actionLabel(t), format: 'count', a: countOf(a, t), b: countOf(b, t) })) },
    { title: 'Cost of each', rows: types.map((t): CompareRow => ({ label: actionLabel(t), format: 'money', decimals: 2, a: costOf(a, t), b: costOf(b, t) })) },
    { title: 'Value, before refunds', rows: typesIn('actionValuesGross').map((t): CompareRow => ({ label: actionLabel(t), format: 'money', a: valueOf(a, t), b: valueOf(b, t) })) },
  ].filter(hasValue)
}

/** An ad's last 7 days, left out when neither ad has them. */
export function lastWeekGroup(a?: CampaignAd, b?: CampaignAd): CompareGroup[] {
  // The backend never estimates revenue for this window: it is always Meta's own figure.
  const week = (ad?: CampaignAd): MetricSource | undefined =>
    ad?.last7d && { ...ad.last7d, revenueBasis: 'meta_action_value' }
  const metrics = METRIC_GROUPS.flatMap((g) => g.metrics).filter(([key]) => LAST_7_DAYS.includes(key))
  return [{ title: 'Last 7 days at last update (not lifetime)', rows: metricRows(metrics, week(a), week(b)) }].filter(hasValue)
}

/** Meta's quality rankings, left out when neither side has them. */
export function rankingGroup(a?: CampaignAdSet | CampaignAd, b?: CampaignAdSet | CampaignAd): CompareGroup[] {
  const text = (v?: string) => (v && v.toUpperCase() !== 'UNKNOWN' ? humanise(v) : null)
  const row = (label: string, key: 'qualityRanking' | 'engagementRanking' | 'conversionRanking'): CompareRow => ({
    label, format: 'text', a: text(a?.[key]), b: text(b?.[key]),
  })
  return [{
    title: 'Meta quality rankings',
    rows: [
      row('Ad quality', 'qualityRanking'),
      row('Engagement', 'engagementRanking'),
      row('Conversion rate', 'conversionRanking'),
    ],
  }].filter(hasValue)
}

// ── Setup facts ──────────────────────────────────────────────────────────────

type Fact = [label: string, value: CellValue | undefined, format?: Format]

const code = (domain: PlainDomain, value?: string) => (value ? plainStatus(domain, value).label : null)
const day = (value?: string | null) => (value ? formatWhen(value) : null)
const names = (list?: Array<{ name?: string }>) => list?.map((x) => x.name).filter(Boolean).join(', ')

function setupGroup(a: Fact[], b: Fact[]): CompareGroup {
  return {
    title: 'Setup',
    // Meta stores "no budget" and "no cap" as 0, so an empty or zero fact is a missing one.
    rows: a.map(([label, value, format = 'text'], i) => ({ label, format, a: value || null, b: b[i][1] || null })),
  }
}

export function campaignSetup(a: Campaign, b: Campaign, accountLabel: (id?: string) => string): CompareGroup {
  const facts = (c: Campaign): Fact[] => [
    ['Ad account', accountLabel(c.metaAccountId)],
    ['Status', code('campaignStatus', c.status)],
    ['Goal', code('objective', c.objective)],
    ['Product', c.productName],
    ['Budget (daily, or total if set that way)', c.budget, 'money'],
    ['Budget setup', c.budgetModel === 'asc' ? "Meta's shopping campaign" : code('budgetModel', c.budgetModel)],
    ['Spending limit', c.spendCap, 'money'],
    ['Bid strategy', humanise(c.bidStrategy)],
    ['Started', day(c.launchedAt)],
    ['Scheduled end', day(c.stopTime)],
    ['Figures cover', coverText(c)],
    ['Figures last updated', day(c.metricsSyncedAt ?? c.syncedAt)],
    ['Where sales value comes from', code('returnBasis', c.revenueBasis)],
  ]
  return setupGroup(facts(a), facts(b))
}

// Meta's other values here are plain on/off statuses, not learning phases.
const LEARNING: Record<string, string> = {
  LEARNING: 'Still learning',
  SUCCESS: 'Finished learning',
  FAIL: 'Not enough results to finish learning',
}

export function adSetSetup(a?: CampaignAdSet, b?: CampaignAdSet): CompareGroup {
  const facts = (s: CampaignAdSet = {}): Fact[] => {
    const t = s.targetingDetail
    return [
      ['Status', code('campaignStatus', s.effectiveStatus || s.status)],
      ['Optimised for', code('metaGoal', s.optimizationGoal)],
      ['Daily budget', s.dailyBudget, 'money'],
      ['Total budget', s.lifetimeBudget, 'money'],
      ['Bid strategy', humanise(s.bidStrategy)],
      ['Bid limit', s.bidAmount, 'money'],
      ['Charged for', humanise(s.billingEvent)],
      ['Learning phase', LEARNING[s.learningStage ?? '']],
      ['Audience', code('audienceKind', s.audienceType)],
      ['Age', s.age],
      ['Gender', humanise(s.gender)],
      ['Places', [s.geo, names(t?.geo?.regions), names(t?.geo?.cities)].filter(Boolean).join(', ')],
      ['Interests', names(t?.interests) || s.interests?.join(', ')],
      ['Custom audiences', names(t?.customAudiences)],
      ['Excluded audiences', names(t?.excludedCustomAudiences)],
      ['Placements', s.placement],
      ['Audience size', s.audienceSize, 'count'],
      ['Starts', day(s.startTime)],
      ['Ends', day(s.endTime)],
    ]
  }
  return setupGroup(facts(a), facts(b))
}

export function adSetup(a?: CampaignAd, b?: CampaignAd): CompareGroup {
  const facts = (ad: CampaignAd = {}): Fact[] => [
    ['Status', code('campaignStatus', ad.effectiveStatus || ad.status)],
    ['Figures from', day(ad.dateStart)],
    ['Figures to', day(ad.dateStop)],
  ]
  return setupGroup(facts(a), facts(b))
}

/** First and last day behind a campaign's lifetime totals, and how many days that is. */
export function runDates(c: Campaign): { start?: string; end?: string; days: number | null } {
  const start = c.launchedAt || c.metricsDateStart || undefined
  const end = (c.status === 'paused' && c.pausedAt) || c.metricsDateStop || c.dataAsOf || undefined
  const span = start && end ? Math.floor((Date.parse(end) - Date.parse(start)) / 86_400_000) + 1 : NaN
  return { start, end, days: span >= 1 ? span : null }
}

function coverText(c: Campaign): string | null {
  const { start, end, days } = runDates(c)
  if (!start && !end) return null
  return `${day(start) ?? 'unknown start'} to ${day(end) ?? 'unknown end'}${days ? ` (${days} day${days === 1 ? '' : 's'})` : ''}`
}

// ── Showing and comparing ────────────────────────────────────────────────────

/** The first valid code. An unrecorded currency reads as rupees, as everywhere else in the dashboard. */
export function currencyOf(...codes: Array<string | undefined>): string {
  return codes.find((c) => c && /^[A-Z]{3}$/.test(c)) ?? 'INR'
}

export function formatMoney(value: number, currency: string, decimals = 0): string {
  if (currency === 'INR') return formatInr(value, { decimals })
  return value.toLocaleString('en-IN', {
    style: 'currency', currency, minimumFractionDigits: decimals, maximumFractionDigits: decimals,
  })
}

export function formatCell(row: CompareRow, value: CellValue, currency: string): string {
  if (value == null) return '—'
  if (typeof value === 'string') return value
  switch (row.format) {
    case 'money': return formatMoney(value, currency, row.decimals)
    case 'percent': return `${value.toFixed(2)}%`
    case 'ratio': return `${value.toFixed(2)}x`
    case 'decimal': return value.toFixed(2)
    default: return value.toLocaleString('en-IN')
  }
}

/** Second minus first, plus which side is better. Money in two currencies is never compared. */
export function compareRow(
  row: CompareRow, currencyA: string, currencyB: string,
): { difference: string; winner: 'a' | 'b' | null } {
  const { a, b } = row
  if (a == null || b == null) return { difference: '—', winner: null }
  if (row.format === 'money' && currencyA !== currencyB) return { difference: 'Different currencies', winner: null }
  if (formatCell(row, a, currencyA) === formatCell(row, b, currencyB)) return { difference: 'Same', winner: null }
  if (typeof a !== 'number' || typeof b !== 'number') return { difference: 'Different', winner: null }

  const gap = b - a
  const sign = gap > 0 ? '+' : '−'
  const size = formatCell(row, Math.abs(gap), currencyA)
  const difference = row.format === 'percent'
    ? `${sign}${size.slice(0, -1)} points`
    : `${sign}${size}${a > 0 ? ` (${sign}${Math.abs((gap / a) * 100).toFixed(0)}%)` : ''}`
  const winner = row.better ? (gap > 0 === (row.better === 'higher') ? 'b' : 'a') : null
  return { difference, winner }
}
