export function formatPickupTime(value, locale, now = new Date()) {
  if (!value) return ''
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  const timeZone = 'Asia/Kuching'
  const day = new Intl.DateTimeFormat('en-CA', { timeZone, dateStyle: 'short' })
  const showDate = day.format(date) !== day.format(now)
  return new Intl.DateTimeFormat(locale || 'en-MY', {
    timeZone, hour: 'numeric', minute: '2-digit', ...(showDate ? { month: 'short', day: 'numeric' } : {}),
  }).format(date)
}
