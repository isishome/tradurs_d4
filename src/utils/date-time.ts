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
