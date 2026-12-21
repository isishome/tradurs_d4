import type { LocationQuery } from 'vue-router'
import { foldAccents } from './item-name'

export interface TradeSummary {
  product: string
  completed: number
  direct: number
  samples: number
  gold: { low: number, median: number, high: number } | null
}

export interface TradeSnapshot {
  since: string
  through: string
  updatedAt: string
  stale: boolean
  season: number
  markets: string[]
  items: TradeSummary[]
  daily: { day: string, completed: number }[]
}

export function statisticsFilters({ market, product, period }: LocationQuery) {
  return {
    market: typeof market === 'string' && /^(?:eternal|unknown|s[1-9]\d{0,3})(?:-hc)?$/.test(market) ? market : 'all',
    period: period === '7d' || period === '30d' ? period : '3m',
    product: typeof product === 'string' && /^(?:other|gear:[a-z0-9_-]{1,32}:[a-z0-9_-]{1,32}|(?:rune|gem|summoning|runewordset|elixir|fixed|aspect):[a-z0-9_-]{1,65})$/.test(product) ? product : ''
  }
}

export function dailySeries(data: TradeSnapshot) {
  // The API returns KST calendar days. Keep them independent of the viewer's time zone.
  const start = Date.parse(data.since)
  const end = Date.parse(data.through)
  const counts = new Map(data.daily.map(d => [d.day, d.completed]))
  const days = []
  for (let time = start; time <= end; time += 86400000) {
    const day = new Date(time).toISOString().slice(0, 10)
    days.push({ day, completed: counts.get(day) ?? 0 })
  }
  return days
}

export function summarize(items: TradeSummary[]) {
  const completed = items.reduce((sum, row) => sum + row.completed, 0)
  const direct = items.reduce((sum, row) => sum + row.direct, 0)
  return { completed, direct, others: completed - direct }
}

export function matchesProduct(label: string, query: string) {
  const normalize = (s: string) => foldAccents(s.normalize('NFKC')).toLowerCase().replace(/\s+/g, '')
  return normalize(label).includes(normalize(query))
}
