export function localDateTime(instant: unknown, locale: string, seconds = false) {
  if (typeof instant !== 'string' || !instant.endsWith('Z')) return ''
  const value = Date.parse(instant)
  if (!Number.isFinite(value)) return ''
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric', month: 'short', day: 'numeric',
    hour: 'numeric', minute: '2-digit', second: seconds ? '2-digit' : undefined,
    timeZoneName: 'short'
  }).format(value)
}

export interface HistoryMonth {
  value: number
  label: string
  timeZone: string
  fromUtc: string
  untilUtc: string
}

export function localHistoryMonths(now = new Date()): HistoryMonth[] {
  const timeZone = new Intl.DateTimeFormat().resolvedOptions().timeZone
  return Array.from({ length: 3 }, (_, value) => {
    const month = now.getMonth() - value
    // Local midnight may have a different UTC offset at each end of the month.
    const start = new Date(now.getFullYear(), month, 1)
    const end = new Date(now.getFullYear(), month + 1, 1)
    return {
      value,
      label: `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}`,
      timeZone, fromUtc: start.toISOString(), untilUtc: end.toISOString()
    }
  })
}
