import { buildVoiceMenu, matchVoiceDish } from './voiceMenuMatch.js'
import { closestVoiceSound, voicePronunciations } from './voicePhonetics.js'

const zhDigits = { 零: 0, 一: 1, 二: 2, 两: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 }
const en = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ')
const ms = 'sifar satu dua tiga empat lima enam tujuh lapan sembilan sepuluh sebelas'.split(' ')
const enTens = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ')
const wordNumber = `(?:${enTens.join('|')})(?:[ -](?:${en.slice(1, 10).join('|')}))?|(?:${ms.slice(2, 10).join('|')})\\s+(?:belas|puluh)(?:\\s+(?:${ms.slice(1, 10).join('|')}))?|${[...en, ...ms].sort((a, b) => b.length - a.length).join('|')}`
const number = `(?:[0-9]+|[零一二两兩三四五六七八九十]{1,3}|${wordNumber})`
const unit = '(?:份|碗|盘|盤|杯|个|個|粒|碟|客|[x×])'
const first = new RegExp(`^(半打|(?:\\d+|[零一二两兩三四五六七八九十]{1,3})\\s*${unit}|(?:\\d+|${wordNumber})\\s+)(.+)$`, 'iu')
const last = new RegExp(`^(.+?)(半打|${number}\\s*${unit})$`, 'iu')
const trailingCountWord = new RegExp(`^(.+?)\\s+([0-9]+|${wordNumber})$`, 'iu')
// Speech transcripts may omit commas. Only split on an explicit add-item cue
// followed by a quantity; leave vague add-ons or corrections for staff to review.
const nextDish = new RegExp(`\\s*(?:再加|仲要|同埋)\\s*(?=(?:半打|${number}(?:\\s*${unit}|\\s)))`, 'iu')
// Whisper may put a pause between "再加一份" and the next dish, or omit the
// comma before an explicit per-portion instruction like "一个不要葱".
const splitAddCue = new RegExp(`((?:再加|仲要|同埋)\\s*${number}\\s*${unit})[ \\t]*[。.,，、]+[ \\t]*(?=[\\p{L}])`, 'giu')
const portionNoteStart = '(?:不要|唔要|走[蔥葱芽]|少(?=\\p{Script=Han}{1,3}(?:[\\s;；。.!！？?，,、]|$))|no\\s|less\\s+rice\\b|kurang\\s+nasi\\b)'
const detachedPortionNote = new RegExp(`[ \\t]+(?=(?:其中)?${number}\\s*${unit}\\s*${portionNoteStart})`, 'giu')
// An unpunctuated total and sub-portion can be adjacent after a dish.
// Require two explicit count+unit phrases and a preserved modifier cue;
// do not invent scope or a missing negation from an unrelated suffix.
const countedPortions = '(?:[0-9]+|[零一二两兩三四五六七八九十]{1,3})\\s*[份碗盘盤杯个個粒碟客]'
const joinedPortionNote = new RegExp(`(${countedPortions})(?=(?:其中)?${countedPortions}\\s*${portionNoteStart})`, 'giu')
const tablePrefix = new RegExp(`^(?:(${number})\\s*(?:号桌|號桌|号台|號台|号|號)|(?:table|meja)\\s+(${number})(?![\\w-]))\\s*[:：-]?\\s*`, 'iu')
const instructions = new Map([
  ['不要葱', '不要葱'], ['不要蔥', '不要葱'], ['不要豆芽', '不要豆芽'], ['不要辣', '不要辣'], ['少辣', '少辣'], ['多辣', '多辣'],
  ['不要萝卜', '不要萝卜'], ['不要蘿蔔', '不要萝卜'], ['不要洋葱', '不要洋葱'], ['不要洋蔥', '不要洋葱'],
  ['不要炸葱', '不要炸葱'], ['不要炸蔥', '不要炸葱'], ['不要大葱', '不要大葱'], ['不要大蔥', '不要大葱'],
  ['不要虾米', '不要虾米'], ['不要蝦米', '不要虾米'], ['不要蒜米', '不要蒜米'],
  ['不要放菜', '不要菜'], ['不要菜', '不要菜'],
  ['不要虾', '不要虾'], ['不要蝦', '不要虾'], ['不要腊肠', '不要腊肠'], ['不要臘腸', '不要腊肠'], ['不要腊腸', '不要腊肠'],
  ['走葱', '不要葱'], ['走蔥', '不要葱'], ['唔要葱', '不要葱'], ['唔要蔥', '不要葱'],
  ['走豆芽', '不要豆芽'], ['走芽菜', '不要豆芽'], ['唔要豆芽', '不要豆芽'], ['唔要芽菜', '不要豆芽'],
  ['唔要蝦', '不要虾'], ['唔要虾', '不要虾'], ['唔要臘腸', '不要腊肠'], ['唔要腊肠', '不要腊肠'],
  ['少糖', '少糖'], ['不要冰', '不要冰'], ['少冰', '少冰'], ['加蛋', '加蛋'], ['加面', '加面'], ['加麵', '加面'],
  ['no onion', 'no onion'], ['no spring onion', 'no spring onion'], ['no spring onions', 'no spring onions'],
  ['no sausage', 'no sausage'], ['no bean sprouts', 'no bean sprouts'], ['no shrimp', 'no shrimp'], ['no ice', 'no ice'],
  ['less spicy', 'less spicy'], ['less sugar', 'less sugar'], ['less rice', 'less rice'], ['extra egg', 'extra egg'],
  ['少饭', '少饭'], ['少飯', '少饭'], ['kurang nasi', 'kurang nasi'],
  ['少汤', '少汤'], ['少湯', '少汤'],
  ['kurang manis', 'kurang manis'], ['jangan pedas', 'jangan pedas'], ['tak nak bawang', 'tak nak bawang'], ['tambah telur', 'tambah telur'],
  ['打包', 'take_away'], ['外带', 'take_away'], ['外帶', 'take_away'], ['take away', 'take_away'], ['takeaway', 'take_away'], ['bungkus', 'take_away'],
  ['堂食', 'dine_in'], ['dine in', 'dine_in'], ['dine-in', 'dine_in'], ['makan sini', 'dine_in'],
])
const instructionWords = [...instructions.keys()].sort((a, b) => b.length - a.length)
const invalid = 'Check the dish name or split the order into separate lines.'
const unsureNote = 'Check the spoken note and its quantity.'
const possibleEcho = 'This sounds like menu instructions, not an order. Record again or enter the order manually.'
const noOrder = 'This sounds like conversation, not an order. Record just the order or enter it manually.'
const allergyReview = 'Enter allergy or dietary restrictions manually before adding the order.'
const trueOrderTypes = new Set(['dine_in', 'take_away'])
const preparation = /^(不要|少)(.+)$/u
const unresolvedModifier = /(不要|唔要|走|少)((?:(?!不要|唔要|走|少|加)[\p{Script=Han}]){1,4})$/u
const drinkName = /饮料|飲品|饮品|汽水|咖啡|奶茶|果汁|茶(?:\s|$)|\b(?:beverage|drinks?|coffee|tea|teh|kopi|juice|soda|lemonade)\b/iu
const kitchenNotes = new Set(['不要葱','不要洋葱','不要大葱','不要炸葱','少饭','少糖','少冰'])
const drinkNotes = new Set(['少糖','少冰'])
const noteVocabulary = [...new Set(instructions.values())].flatMap(note => {
  const parts = note.match(preparation)
  return parts ? [{ note, prefix: parts[1], forms: voicePronunciations(parts[2]) }] : []
})

const paragraphSplit = /[;；。.!！？?，,、\n]+/u
function detectDraftHazard(text, index) {
  if (/菜[单單][词詞][汇彙]|餐[厅廳][点點]餐\s*[，,]\s*(?:夹|夾)用|\bmenu\s+(?:vocabulary|hints?|terms)\b/iu.test(text)) return possibleEcho
  if (/过敏|過敏|敏感症|\b(?:allerg\w*|alergi|alahan)\b/iu.test(text)) return allergyReview
  if (/我(?:觉|覺)得|你(?:觉|覺)得|我跟.{0,18}(?:讲|講|说|說)|不要点餐|不要下单|不要下單|\b(?:we were talking|i was telling|don't place (?:an?|the) order|do not order|i think|we were saying)\b/iu.test(text)) return noOrder
  // A copied menu can lack the header. Three or more bare catalogue names
  // are different from an order with spoken quantities or instructions.
  const clauses = text.split(paragraphSplit).map(part => part.trim()).filter(Boolean)
  if (clauses.length >= 3) {
    const bare = clauses.map(part => matchVoiceDish(part, index, { rankPhonetic: false }))
    const ids = bare.filter(m => m.automatic).map(m => m.entries[0].id)
    if (ids.length >= 3 && (ids.length === clauses.length || new Set(ids).size < ids.length)) return possibleEcho
  }
  return null
}

function toNumber(value) {
  const input = value.trim().toLowerCase().replace(/-/g, ' ')
  if (/^\d+$/.test(input)) return Number(input)
  if (input === '半打') return 6
  if (Object.hasOwn(zhDigits, input)) return zhDigits[input]
  if (/^[一二三四五六七八九]?十[一二三四五六七八九]?$/u.test(input)) {
    const [a, b] = input.split('十')
    return (a ? zhDigits[a] : 1) * 10 + (b ? zhDigits[b] : 0)
  }
  if (en.includes(input)) return en.indexOf(input)
  if (ms.includes(input)) return ms.indexOf(input)
  const [a, b, c] = input.split(/\s+/)
  if (enTens.includes(a)) return (enTens.indexOf(a) + 2) * 10 + (b ? en.indexOf(b) : 0)
  if (ms.includes(a) && b === 'belas') return 10 + ms.indexOf(a)
  if (ms.includes(a) && b === 'puluh') return 10 * ms.indexOf(a) + (c ? ms.indexOf(c) : 0)
  return NaN
}

function parseQuantity(value) {
  return toNumber(value.trim().replace(new RegExp(`${unit}$`, 'iu'), ''))
}

function collectInstructions(value, { allowUnresolved = true } = {}) {
  let rest = value.trim()
  const notes = []
  let orderType
  let conflict = false
  while (rest) {
    const folded = rest.toLowerCase()
    const word = instructionWords.find(key => {
      if (!folded.endsWith(key)) return false
      if (!/^[a-z]/.test(key)) return true
      return !/[a-z]/.test(folded.at(-key.length - 1) ?? '')
    })
    if (!word) {
      if (!allowUnresolved) break
      const unknown = rest.match(unresolvedModifier)
      if (!unknown) break
      notes.unshift({ raw: unknown[0], prefix: unknown[1] === '少' ? '少' : '不要', forms: voicePronunciations(unknown[2]) })
      rest = rest.slice(0, -unknown[0].length).trimEnd()
      continue
    }
    rest = rest.slice(0, -word.length).replace(/[\s:：-]+$/u, '')
    const instruction = instructions.get(word)
    if (trueOrderTypes.has(instruction)) {
      conflict ||= Boolean(orderType && orderType !== instruction)
      orderType = instruction
    } else notes.unshift(instruction)
  }
  return { rest, notes, orderType, conflict }
}

// A clause such as "炒饭不要葱两份" has a count after a literal prep note.
// Only accept the new order of tokens when the entire remaining span names one
// menu item (or an existing menu ambiguity); don't split at a guessed dish
// boundary or consume a second count as part of an unknown note.
function collectCountAfterNote(part, menuMatch) {
  const options = { allowUnresolved: false }
  const after = collectInstructions(part, options)
  const tail = after.rest.match(last) ?? after.rest.match(trailingCountWord)
  if (!tail || menuMatch(after.rest).entries.length || menuMatch(tail[1].trim()).entries.length) return null
  const before = collectInstructions(tail[1], options)
  if (!before.notes.length || !menuMatch(before.rest).entries.length) return null
  const notes = [...before.notes, ...after.notes]
  // Don't expand support for add-ons that may require priced options.
  if (notes.some(note => /^(?:加|extra\s|tambah\s)/iu.test(note))) return null
  return {
    rest: before.rest, quantityText: tail[2], notes, orderType: after.orderType ?? before.orderType,
    conflict: before.conflict || after.conflict || Boolean(before.orderType && after.orderType && before.orderType !== after.orderType),
  }
}

function resolveNotes(tokens, item, explicitlyScoped) {
  const notes = []
  const corrections = []
  const isDrink = drinkName.test(`${item.categoryName ?? ''} ${item.name}`)
  for (const token of tokens) {
    if (typeof token === 'string') { notes.push(token); continue }
    if (!explicitlyScoped) return null
    const matches = noteVocabulary.filter(candidate => {
      if (candidate.prefix !== token.prefix) return false
      if (drinkNotes.has(candidate.note) && !isDrink || candidate.note === '少汤' && isDrink) return false
      return closestVoiceSound(token.forms, candidate.forms)?.alignedCost === 0
    })
    const [only] = matches
    if (matches.length !== 1 || !kitchenNotes.has(only.note) || (isDrink && !drinkNotes.has(only.note))) return null
    notes.push(only.note)
    corrections.push({ kind: 'note', from: token.raw, to: only.note })
  }
  return { notes, corrections }
}

export function parseCounterVoiceOrder(text, menu, defaultType, choices = {}, index = buildVoiceMenu(menu)) {
  if (text.length > 1500) return { lines: [{ error: 'Voice draft is too long.' }], tableNumber: null }
  const normalized = text.normalize('NFKC').replace(splitAddCue, '$1 ')
  const hazard = detectDraftHazard(normalized, index)
  if (hazard) return { lines: [{ error: hazard, issue: 'transcript' }], tableNumber: null }
  const menuMatch = name => matchVoiceDish(name, index, { rankPhonetic: false })
  const knownName = name => menuMatch(name).automatic
  const clauses = normalized.split(paragraphSplit)
    .flatMap(line => knownName(line.trim()) ? [line] : line.replace(joinedPortionNote, '$1 ').split(detachedPortionNote))
    .flatMap(line => {
      const parts = nextDish.test(line) && !knownName(line.trim()) ? line.split(nextDish) : [line]
      return parts.map((part, i) => ({
        raw: part.trim().replace(/\s+/gu, ' ').replace(/^(?:再加|仲要|同埋)\s*(?=[0-9零一二两兩三四五六七八九十])/u, ''),
        startsNewDish: i > 0 || /^(?:再加|仲要|同埋)/u.test(part.trim()),
      }))
    }).filter(({ raw }) => raw)
  if (clauses.length > 30) return { lines: [{ error: 'Voice draft is too long.' }], tableNumber: null }
  let tableNumber = null
  let currentType = defaultType
  let intent = 'order'
  let previous = null
  const lines = []
  const reject = (raw, fields = {}) => { lines.push({ raw, error: invalid, ...fields }); previous = null }
  const rejectNote = raw => reject(raw, { issue: 'note', error: unsureNote })
  for (const [clauseIndex, { raw, startsNewDish }] of clauses.entries()) {
    if (startsNewDish) previous = null
    let part = raw
    const table = part.match(tablePrefix)
    if (table) {
      const n = toNumber(table[1] ?? table[2])
      if (!Number.isSafeInteger(n) || n < 1 || (tableNumber !== null && tableNumber !== String(n))) { reject(raw); continue }
      tableNumber = String(n)
      part = part.slice(table[0].length)
      if (!part) continue
    }

    const lower = part.toLowerCase()
    if (/^(?:加单|加單|add to (?:this|the) order|tambah pesanan)$/iu.test(lower)) { intent = 'addition'; continue }
    // Corrections are limited to this unsaved transcript. Never undo a submitted order.
    const lastCount = lower.match(new RegExp(`^(?:actually\\s+make\\s+that|改成)\\s*(${number})\\s*(?:${unit})?$`, 'iu'))
    const extraCount = lower.match(new RegExp(`^(?:tambah|加多)\\s*(${number})\\s*(?:${unit})?\\s*(?:lagi)?$`, 'iu'))
    const namedCorrection = part.match(new RegExp(`^(.+?)改成\\s*(${number})\\s*(?:${unit})?$`, 'iu'))
      ?? part.match(new RegExp(`^(.+?)加多\\s*(${number})\\s*(?:${unit})?$`, 'iu'))
    const namedCancel = part.match(/^刚才那个\s*(.+?)\s*不要了$/u)
    if (namedCorrection || namedCancel) {
      const target = matchVoiceDish((namedCorrection ?? namedCancel)[1], index, { rankPhonetic: false })
      const matching = target.automatic ? lines.filter(line => line.item?.id === target.entries[0].id) : []
      if (matching.length !== 1) { reject(raw); continue }
      const row = matching[0]
      if (namedCancel) { lines.splice(lines.indexOf(row), 1); if (previous === row) previous = null; continue }
      const count = toNumber(namedCorrection[2])
      const next = part.includes('加多') ? row.quantity + count : count
      if (!Number.isInteger(count) || count < 1 || next > 50) { reject(raw); continue }
      row.quantity = next
      row.assumedQuantity = false
      continue
    }
    if (lastCount || extraCount || /^(?:cancel the last item|取消最后一项|取消最後一項)$/iu.test(lower)) {
      const requested = lastCount || extraCount
      const count = requested ? toNumber(requested[1]) : 0
      const next = extraCount ? (previous?.quantity ?? 0) + count : count
      if (!previous?.item || (requested && (!Number.isInteger(count) || count < 1 || next > 50))) { reject(raw); continue }
      if (requested) { previous.quantity = next; previous.assumedQuantity = false }
      else { lines.splice(lines.indexOf(previous), 1); previous = null }
      continue
    }

    const isKnownFullName = knownName(part)
    const noteBeforeCount = !isKnownFullName && collectCountAfterNote(part, menuMatch)
    const { rest, notes, orderType, conflict } = noteBeforeCount ||
      (isKnownFullName ? { rest: part, notes: [] } : collectInstructions(part))
    const orderedName = isKnownFullName ? part : rest
    const prefix = isKnownFullName || noteBeforeCount ? null : orderedName.replace(/^(?:其中|of those\s+)/iu, '').match(first)
    const suffix = isKnownFullName || noteBeforeCount || prefix ? null : orderedName.match(last) ?? orderedName.match(/^(.+?)\s+(\d+)$/u)
    const quantityText = noteBeforeCount?.quantityText ?? prefix?.[1] ?? suffix?.[2]
    const assumedQuantity = quantityText === undefined
    const quantity = assumedQuantity ? 1 : parseQuantity(quantityText)
    const dish = (prefix?.[2] ?? suffix?.[1] ?? orderedName).trim()
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 50 || conflict) { reject(raw); continue }

    // "one no onion / 一个不要葱" is a modification to the prior dish, not a new dish.
    const bareQuantity = rest.match(new RegExp(`^(?:其中)?(${number})\\s*(?:${unit})?$`, 'iu'))
    if (!isKnownFullName && !noteBeforeCount && (notes.length || orderType) && (!rest || bareQuantity)) {
      if (!previous && !rest && !notes.length) { currentType = orderType; continue }
      if (!previous?.item) { notes.length ? rejectNote(raw) : reject(raw); continue }
      const selectedCount = rest ? toNumber(bareQuantity[1]) : previous.quantity
      if (!Number.isInteger(selectedCount) || selectedCount < 1 || selectedCount > previous.quantity || (rest && previous.assumedQuantity)) { rejectNote(raw); continue }
      const resolved = resolveNotes(notes, previous.item, Boolean(rest) && !previous.assumedQuantity)
      if (!resolved) { rejectNote(raw); continue }
      const amended = { ...previous, raw, quantity: selectedCount, orderType: orderType ?? previous.orderType,
        notes: [previous.notes, ...resolved.notes].filter(Boolean).join(' · '),
        corrections: [...(previous.corrections ?? []), ...resolved.corrections] }
      if(new Set(amended.notes.split(' · ').filter(n=>['不要辣','少辣','多辣'].includes(n))).size>1){ rejectNote(raw); continue }
      if (selectedCount < previous.quantity) {
        previous.quantity -= selectedCount
        lines.splice(lines.indexOf(previous), 0, amended)
      } else {
        Object.assign(previous, amended)
        if (rest) previous = null
      }
      continue
    }

    const { entries, automatic, correction } = matchVoiceDish(dish, index, { orderContext: !assumedQuantity })
    const choice = choices[clauseIndex]
    const item = choice?.kind === 'manual' ? menu.find(entry => entry.id === choice.id)
      : automatic ? entries[0] : entries.find(entry => entry.id === choice)
    if (!item) {
      reject(raw, { clauseIndex, spokenName: dish, quantity, candidates: entries.filter(entry => entry.isAvailable), orderType: orderType ?? currentType,
        notes: notes.map(note => typeof note === 'string' ? note : note.raw).join(' · ') })
      continue
    }
    if (!item.isAvailable || item.optionGroups?.length) {
      reject(raw, { error: 'This dish is unavailable or needs manual options.', clauseIndex, spokenName:dish,
        quantity, notes:notes.map(note => typeof note === 'string' ? note : note.raw).join(' · '),
        candidates:item.isAvailable?[item]:[], orderType:orderType??currentType })
      continue
    }
    const resolved = resolveNotes(notes, item, !assumedQuantity)
    if (!resolved || new Set(resolved.notes.filter(n=>['不要辣','少辣','多辣'].includes(n))).size>1) { rejectNote(raw); continue }
    previous = { raw, clauseIndex, item, quantity, assumedQuantity, orderType: orderType ?? currentType, notes: resolved.notes.join(' · '),
      corrections: [...(!choice && correction ? [correction] : []), ...resolved.corrections] }
    lines.push(previous)
  }
  return { tableNumber, lines, intent }
}

export function parseCounterVoiceDraft(text, menu, defaultType, choices, index) {
  return parseCounterVoiceOrder(text, menu, defaultType, choices, index).lines
}
