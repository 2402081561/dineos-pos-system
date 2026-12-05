export function validateMenuVoiceAliases(value) {
  if (value === undefined) return undefined
  if (!Array.isArray(value) || value.length > 20) throw new Error('Use at most 20 voice aliases per dish.')
  const seen = new Set()
  return value.map(entry => {
    const text = typeof entry === 'string' ? entry.normalize('NFKC').trim().replace(/\s+/gu, ' ') : ''
    if (text.length > 80 || !/[\p{L}\p{N}]/u.test(text) || /[\p{Cc}\p{Cf}]/u.test(text)) throw new Error('Voice aliases must contain 1 to 80 characters.')
    const key = text.toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '')
    if (seen.has(key)) throw new Error('Remove duplicate voice aliases for this dish.')
    seen.add(key)
    return text
  })
}
