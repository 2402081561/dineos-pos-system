import { pinyin } from 'pinyin-pro'
import ToJyutping from 'to-jyutping'

// Retain the original key for legacy candidate ranking and benchmark replay.
export const mandarinSoundKey = name => pinyin(name, { toneType: 'none', type: 'array' })

const han = /\p{Script=Han}/u
const chunks = /[a-z]+|\p{Script=Han}+/gu
const initials = /^(?:zh|ch|sh|ng|gw|kw|[bpmfdtnlgkhjqxzcsrwyv])/u
const neighbouringInitials = [['n', 'l'], ['k', 'g'], ['b', 'p'], ['d', 't'], ['f', 'v'],
  ['s', 'sh', 'zh'], ['c', 'ch'], ['j', 'z'], ['w', 'y']]
const neighbouringFinals = [['an', 'ang'], ['en', 'eng'], ['in', 'ing'], ['on', 'ong'],
  ['ong', 'ung'], ['a', 'aa'], ['e', 'ei'], ['eo', 'oe']]

function latinSyllables(word) {
  // Local, deterministic approximation for English/Malay renderings. It is
  // deliberately not a pronunciation dictionary or a language detector.
  const nuclei = [...word.matchAll(/[aeiouy]+/gu)]
  if (!nuclei.length) return [word]
  let offset = 0
  return nuclei.map((nucleus, i) => {
    const right = nuclei[i + 1]?.index
    const next = right === undefined ? word.length : Math.max(nucleus.index + nucleus[0].length,
      right - (/^(?:ng|sh|ch|th|kw|ny)/u.test(word.slice(right - 2, right)) ? 2 : 1))
    const part = word.slice(offset, next)
    offset = next
    // "mee" and "me" are the same open vowel in these short syllables;
    // other long-vowel folds are normalized only on the Latin channel.
    return part.replace(/ee|ie|ea/gu, 'i').replace(/ck/gu, 'k').replace(/ph/gu, 'f')
      .replace(/^([b-dfghj-np-tv-z]+)e$/u, '$1i')
  })
}

export function voicePronunciations(value) {
  const normalized = String(value ?? '').normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '')
  if (normalized.length > 120) return {}
  const tokens = normalized.match(chunks) ?? []
  // Do not silently discard digits, other writing systems or symbols when
  // matching a name. Quantity has already been separated by the parser.
  if (!tokens.length || /[^a-z\p{Script=Han}\s'’-]/u.test(normalized)) return {}
  const build = convert => tokens.flatMap(token => han.test(token) ? convert(token) : latinSyllables(token))
  const pinyinKey = build(token => mandarinSoundKey(token))
  const jyutpingKey = build(token => ToJyutping.getJyutpingList(token).map(([ch, sound]) => sound?.replace(/[1-6]$/u, '') ?? ch))
  const valid = key => key.length > 0 && key.length <= 20 && key.every(syllable => /^[a-zü]+$/u.test(syllable))
  return { mandarin: valid(pinyinKey) ? pinyinKey : null, cantonese: valid(jyutpingKey) ? jyutpingKey : null }
}

// Distance uses integer linguistic costs, not a confidence percentage. A
// syllable insertion or deletion is intentionally much costlier than one
// common onset/rime variation.
function changeCost(a, b) {
  if (a === b) return 0
  const left = a.match(initials)?.[0] ?? '', right = b.match(initials)?.[0] ?? ''
  const af = a.slice(left.length), bf = b.slice(right.length)
  if (af && af === bf && neighbouringInitials.some(group => group.includes(left) && group.includes(right))) return 1
  if (left === right && neighbouringFinals.some(group => group.includes(af) && group.includes(bf))) return 1
  return 3
}

export function phoneticDistance(left, right) {
  let row = Array.from({ length: right.length + 1 }, (_, i) => 4 * i)
  let alignedCost = left.length === right.length ? 0 : Infinity
  let anchors = 0
  for (const [index, syllable] of left.entries()) {
    const next = [(index + 1) * 4]
    for (let j = 1; j <= right.length; j++) {
      const cost = changeCost(syllable, right[j - 1])
      next[j] = Math.min(row[j] + 4, next[j - 1] + 4, row[j - 1] + cost)
    }
    if (left.length === right.length) {
      const cost = changeCost(syllable, right[index])
      alignedCost += cost
      if (cost === 0) anchors++
    }
    row = next
  }
  return { distance: row[right.length], alignedCost, anchors, syllables: Math.max(left.length, right.length) }
}

export function closestVoiceSound(left, right) {
  let best = null
  for (const dialect of ['mandarin', 'cantonese']) {
    const a = left[dialect], b = right[dialect]
    if (!a || !b) continue
    // Within either channel, Han and Latin segments can align. Do not compare
    // an entirely Mandarin reading with an unrelated Cantonese reading.
    const match = phoneticDistance(a, b)
    if (!best || match.distance < best.distance
      || (match.distance === best.distance && match.anchors > best.anchors)) best = match
  }
  return best
}

export const VOICE_CORRECTION_POLICIES = ['exact-sound', 'anchored', 'broad-probe']
export const DEFAULT_VOICE_CORRECTION = 'anchored'
