// Store international digits only, as required by the wa.me click-to-chat URL.
export function normalizeTakeawayWhatsAppNumber(value) {
  if (typeof value !== 'string' || value.length > 32 || /[^\d+ ().-]/.test(value)) return null
  if (!value.trim()) return ''
  const compact = value.replace(/[ ().-]/g, '')
  if (/^0[1-9]\d{7,9}$/.test(compact)) return `60${compact.slice(1)}`
  return /^\+?[1-9]\d{7,14}$/.test(compact) ? compact.replace(/^\+/, '') : null
}
