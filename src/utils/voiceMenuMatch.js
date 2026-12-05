import { closestVoiceSound, voicePronunciations, DEFAULT_VOICE_CORRECTION } from './voicePhonetics.js'

export const voiceTextKey = value => String(value ?? '').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '')
const han = /\p{Script=Han}/u
const koloNames = ['Fried Kolo Mee', 'Kolo Mee', '炒哥罗面', '炒哥羅麵', '哥罗面', '哥羅麵', '炒高劳面', '炒高勞麵', '高劳面', '高勞麵']
const localGroups = [
  [koloNames, ['kolo mee', 'kolok mee', 'kolo mi', 'kolo me', '炒果劳面', '炒果羅麵', '果劳面', '果羅麵', '炒锅烙面']],
  [['Cantonese Kway Teow'], ['Cantonese 粿条', 'Cantonese 粿條', 'Cantonese 餅條']],
  [['滑蛋河', '滑蛋河粉', '滑蛋粿条', '滑蛋粿條', 'Wat Tan Hor'], ['瓦丹河', 'Wat Tan Hor']],
].map(([names, aliases]) => ({ names: new Set(names.map(voiceTextKey)), canonicalForms: names,
  words: new Set([...names, ...aliases].map(voiceTextKey)) }))
const uncertainKolo = new Set(['炒菠萝面', '炒菠蘿麵', '菠萝面', '菠蘿麵'])
const uncertainWatTanHor = new Set(['哇丹河', '哇蛋河'])
const genericRice = new Set(['炒饭', '炒飯', 'friedrice', 'nasigoreng'])

function rawNameParts(name) {
  const value = String(name ?? '').normalize('NFKC')
  const pieces = value.split(/\s*(?:\/|｜|\||[()])\s*/u)
  // Menus often contain the full English and Chinese names next to each other.
  // Only strip a language boundary at whitespace, not inside a variant name.
  const bilingual = value.match(/^([\p{Script=Latin}][\p{Script=Latin}.'-]*(?: +[\p{Script=Latin}.'-]+)+)\s*([\p{Script=Han}]+)$/u)
  return [...new Set([value, ...pieces, ...(bilingual?.slice(1) ?? [])].map(part => part.trim()).filter(Boolean))]
}

function nameParts(name) {
  return rawNameParts(name).map(voiceTextKey).filter(Boolean)
}

function approvedAliases(item) {
  if (!Array.isArray(item.voiceAliases)) return []
  return item.voiceAliases.flatMap(value => {
    const text = typeof value === 'string' ? value : value?.text
    // Older study exports stored multiple approved aliases in one array entry.
    // Split aliases only, not model output: broadening fuzzy matches remains
    // unsafe, and duplicate aliases across dishes still require a choice.
    return typeof text === 'string' ? text.normalize('NFKC').split('|').map(s => s.trim()).filter(Boolean) : []
  })
}

export function buildVoiceMenu(menu, phoneticKey, { correctionPolicy = DEFAULT_VOICE_CORRECTION } = {}) {
  return {
    entries: menu.map(item => {
      const names = new Set(nameParts(item.name))
      const approved = approvedAliases(item)
      const keys = new Set([...names, ...approved.map(voiceTextKey).filter(Boolean)])
      const groups = localGroups.filter(group => [...names].some(key => group.names.has(key)))
      // Score names already recognised for this menu entry, not previous
      // mistranscriptions or any name for a dish that isn't on the menu.
      const pronunciations = [...new Set([...rawNameParts(item.name), ...approved, ...groups.flatMap(group => group.canonicalForms)])].map(voicePronunciations)
      return { item, names, keys, groups, pronunciations,
        sounds: phoneticKey ? [...keys].filter(key => han.test(key)).map(phoneticKey).filter(Boolean) : [] }
    }),
    phoneticKey,
    correctionPolicy,
  }
}

function oneEdit(left, right) {
  if (left.length > right.length) return oneEdit(right, left)
  if (right.length - left.length > 1) return false
  let a = 0, b = 0, edits = 0
  while (a < left.length && b < right.length) {
    if (left[a] === right[b]) { a++; b++; continue }
    if (++edits > 1) return false
    if (left.length === right.length) a++
    b++
  }
  return edits + right.length - b <= 1
}

export function matchVoiceDish(name, index, { orderContext = false, rankPhonetic = true } = {}) {
  const key = voiceTextKey(name)
  if (!key || key.length > 120) return { entries: [], automatic: false }
  const { entries, phoneticKey } = index
  const exact = entries.filter(entry => voiceTextKey(entry.item.name) === key)
  const choose = (matches, automatic = true) => ({ entries: matches.map(entry => entry.item), automatic: automatic && matches.length === 1 })
  if (exact.length) return choose(entries.filter(entry=>exact.includes(entry)||entry.keys.has(key)))
  if (genericRice.has(key)) return choose(entries.filter(entry => [...entry.keys].some(value => /炒[饭飯]|friedrice|nasigoreng/.test(value))), false)
  const approved = entries.filter(entry => entry.keys.has(key) || entry.groups.some(group => group.words.has(key)))
  if (approved.length) return choose(approved)
  if (!rankPhonetic) return choose([], false)
  // This shop calls its Cantonese Kway Teow "Wat Tan Hor". If the menu does
  // not explicitly list that name or alias, suggest the dish for confirmation.
  if (localGroups[2].words.has(key)) return choose(entries.filter(entry => entry.groups.includes(localGroups[1])), false)
  if (uncertainKolo.has(key)) return choose(entries.filter(entry => entry.groups.includes(localGroups[0])), false)
  // A negation or modifier that wasn't parsed must not disappear into a fuzzy match.
  if (/不要|唔要|加|少|多|(?:^|\s)(?:no|less|extra|jangan|tambah|kurang|tak\s+nak)(?:\s|$)/iu.test(name) || /不要|唔要|走[葱蔥芽]|要葱|要蔥|要辣|要冰/u.test(key)) {
    return choose([], false)
  }
  const queryPronunciation = voicePronunciations(name)
  const phonetic = entries.flatMap(entry => {
    let best
    for (const forms of entry.pronunciations) {
      const match = closestVoiceSound(queryPronunciation, forms)
      if (match && (!best || match.distance < best.distance
        || (match.distance === best.distance && match.anchors > best.anchors))) best = match
    }
    return best && best.distance <= 3 && best.anchors >= 1 ? [{ entry, ...best }] : []
  }).sort((a, b) => a.distance - b.distance || b.anchors - a.anchors)
  const first = phonetic[0]
  const regionalCandidates = uncertainWatTanHor.has(key)
    ? entries.filter(entry => entry.groups.includes(localGroups[1]) || entry.groups.includes(localGroups[2]))
    : []
  const maxCost = { 'exact-sound': 0, anchored: 1, 'broad-probe': 3 }[index.correctionPolicy] ?? -1
  if (orderContext && first?.entry.item.isAvailable && first.syllables >= 3
    && first.anchors >= first.syllables - 1 && first.alignedCost <= maxCost
    && !regionalCandidates.some(candidate => candidate !== first.entry)
    && (!phonetic[1] || phonetic[1].distance > first.distance + 1)) {
    return { ...choose([first.entry]), correction: { kind: 'dish', from: name, to: first.entry.item.name } }
  }
  if (regionalCandidates.length) return choose([...new Set([...regionalCandidates, ...phonetic.map(row => row.entry)])]
    .filter(entry => entry.item.isAvailable).slice(0, 4), false)
  if (phonetic.length) return choose(phonetic.map(row => row.entry).filter(entry => entry.item.isAvailable).slice(0, 4), false)
  const sound = phoneticKey && han.test(key) ? phoneticKey(key) : null
  const ranked = entries.flatMap(entry => {
    if (!entry.item.isAvailable) return []
    const score = sound?.length >= 3 && entry.sounds.some(other => other.length === sound.length && other.every((part, i) => part === sound[i])) ? 3
      : sound?.length >= 3 && entry.sounds.some(other => other.length === sound.length && oneEdit(sound, other)) ? 2
      : [...entry.keys].some(other => han.test(other) === han.test(key) && Math.min(key.length, other.length) >= (han.test(key) ? 4 : 6) && oneEdit(key, other)) ? 1 : 0
    return score ? [{ entry, score }] : []
  }).sort((a, b) => b.score - a.score)
  return choose(ranked.slice(0, 4).map(({ entry }) => entry), false)
}

export function voiceMenuVocabulary(menu) {
  const phrases = new Set()
  function add(phrase) {
    if (typeof phrase === 'string' && phrase.trim() && phrase.length <= 120 && phrases.size < 100) phrases.add(phrase.trim())
  }
  for (const item of menu) {
    if (!item.isAvailable) continue
    add(item.name)
    for (const alias of approvedAliases(item)) add(alias)
    for (const key of nameParts(item.name)) {
      if (han.test(key) && /^[\p{Script=Han}]+$/u.test(key)) add(key)
    }
  }
  for (const item of menu) {
    if (!item.isAvailable) continue
    add(item.categoryName)
    const keys = nameParts(item.name)
    for (const group of localGroups) {
      if (!keys.some(key => group.names.has(key))) continue
      for (const word of group.words) if (han.test(word) && /^[\p{Script=Han}]+$/u.test(word)) add(word)
      if (group === localGroups[0]) add('Kolo Mee')
    }
  }
  return [...phrases]
}
