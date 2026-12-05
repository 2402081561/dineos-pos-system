import test from 'node:test'
import assert from 'node:assert/strict'
import { parseCounterVoiceDraft } from '../src/utils/counterVoiceDraft.js'

const noodle = { id: 'noodle', name: '炒哥罗面', isAvailable: true }
const soup = { id: 'soup', name: '番茄面', isAvailable: true }

test('keeps different portions, notes and takeaway choices separate', () => {
  const lines = parseCounterVoiceDraft('一份炒哥罗面，一份炒哥罗面不要葱；一碗番茄面打包。', [noodle, soup], 'dine_in')
  assert.deepEqual(lines.map(({ item, quantity, notes, orderType }) => [item.id, quantity, notes, orderType]), [
    ['noodle', 1, '', 'dine_in'],
    ['noodle', 1, '不要葱', 'dine_in'],
    ['soup', 1, '', 'take_away'],
  ])
})

test('flags uncertain lines rather than guessing the dish or dropping details', () => {
  for (const text of ['我男朋友虾', '一份炒哥罗面，一个不要葱，一个不要豆芽', '两份炒哥罗面打包堂食', '51份炒哥罗面', '炒哥罗面0份', '炒哥罗面一份要葱']) {
    assert(parseCounterVoiceDraft(text, [noodle], 'dine_in').some(line => line.error), text)
  }
  assert(parseCounterVoiceDraft('一份炒哥罗面', [noodle, { ...noodle, id: 'duplicate' }], 'dine_in')[0].error)
  assert(parseCounterVoiceDraft('一份炒哥罗面', [{ ...noodle, optionGroups: [{}] }], 'dine_in')[0].error)
})

test('understands a spoken dish alias and separate notes for each portion', () => {
  const lines = parseCounterVoiceDraft('两个炒果劳面，一个不要葱，一个不要豆芽', [{ ...noodle, name: 'Fried Kolo Mee 炒哥罗面' }], 'dine_in')
  assert.deepEqual(lines.map(line => [line.item?.id, line.quantity, line.notes]), [
    ['noodle', 1, '不要葱'],
    ['noodle', 1, '不要豆芽'],
  ])
})

test('matches local pronunciations against the current menu only', () => {
  const bilingual = { ...noodle, name: 'Fried Kolo Mee 炒哥罗面' }
  const [line] = parseCounterVoiceDraft('高劳面', [bilingual], 'dine_in')
  assert.equal(line.item.id, noodle.id)
  assert.equal(line.quantity, 1)
  assert.equal(line.assumedQuantity, true)
  assert(parseCounterVoiceDraft('高劳面', [soup], 'dine_in')[0].error)
  const distinct = { id: 'literal', name: '高劳面', isAvailable: true }
  assert.equal(parseCounterVoiceDraft('高劳面', [bilingual, distinct], 'dine_in')[0].item.id, distinct.id)
  const ambiguous = parseCounterVoiceDraft('高劳面', [bilingual, noodle], 'dine_in')[0]
  assert(ambiguous.error)
  assert.equal(ambiguous.candidates.length, 2)
})

test('pineapple transcription is a suggestion, not an automatic replacement', () => {
  const wording = '两个炒菠萝面不要豆芽'
  const preview = parseCounterVoiceDraft(wording, [noodle], 'dine_in')[0]
  assert(preview.error)
  assert.deepEqual(preview.candidates, [noodle])
  assert.equal(preview.quantity, 2)
  const chosen = parseCounterVoiceDraft(wording, [noodle], 'dine_in', { 0: noodle.id })[0]
  assert.equal(chosen.item.id, noodle.id)
  assert.equal(chosen.notes, '不要豆芽')
  const pineapple = { id: 'pineapple', name: '炒菠萝面', isAvailable: true }
  assert.equal(parseCounterVoiceDraft(wording, [noodle, pineapple], 'dine_in')[0].item.id, pineapple.id)
})

test('understands dish-first orders and preserves quantity and mixed-language notes', () => {
  const rice = { id: 'rice', name: 'Egg Fried Rice 蛋炒饭', isAvailable: true }
  const wet = { id: 'wet', name: '滑蛋河', isAvailable: true }
  const [riceLine] = parseCounterVoiceDraft('炒饭两个不要豆芽', [rice], 'dine_in', { 0: rice.id })
  assert.deepEqual([riceLine.item.id, riceLine.quantity, riceLine.notes], ['rice', 2, '不要豆芽'])
  const [wetLine] = parseCounterVoiceDraft('瓦丹河一份打包', [wet], 'dine_in')
  assert.deepEqual([wetLine.item.id, wetLine.quantity, wetLine.orderType], ['wet', 1, 'take_away'])
  assert(parseCounterVoiceDraft('瓦丹河一份', [{ ...wet, name: 'Cantonese Kway Teow' }], 'dine_in')[0].error)
  const lines = parseCounterVoiceDraft('高劳面两个，一个 no sausage', [noodle], 'dine_in')
  assert.deepEqual(lines.map(({ quantity, notes }) => [quantity, notes]), [[1, 'no sausage'], [1, '']])
  const [one] = parseCounterVoiceDraft('高劳面一个不要葱', [noodle], 'dine_in')
  assert.deepEqual([one.item.id, one.quantity, one.notes], ['noodle', 1, '不要葱'])
})

test('keeps less-rice instructions attached to the right dish and portions', () => {
  const rice = { id: 'butter-rice', name: 'Butter Chicken Rice', voiceAliases: ['奶油鸡饭'], isAvailable: true }
  const menu = [rice, noodle]
  const compact = lines => lines.map(({ item, quantity, notes }) => [item?.id, quantity, notes])
  assert.deepEqual(compact(parseCounterVoiceDraft('Two Butter Chicken Rice, less rice', menu, 'dine_in')),
    [['butter-rice', 2, 'less rice']])
  assert.deepEqual(compact(parseCounterVoiceDraft('两份奶油鸡饭 一个少飯，再加一份炒哥罗面', menu, 'dine_in')),
    [['butter-rice', 1, '少饭'], ['butter-rice', 1, ''], ['noodle', 1, '']])
  assert.deepEqual(compact(parseCounterVoiceDraft('dua Butter Chicken Rice kurang nasi', menu, 'dine_in')),
    [['butter-rice', 2, 'kurang nasi']])
  assert(parseCounterVoiceDraft('less rice', menu, 'dine_in')[0].error)
})

const rice = { id: 'rice', name: '炒饭', isAvailable: true }
const beeHoon = { id: 'bee-hoon', name: '马尼菜炒米粉', isAvailable: true }
const tea = { id: 'tea', name: '冰茶', voiceAliases: ['Iced Tea'], categoryName: 'Drinks', isAvailable: true }
const mixedMenu = [rice, beeHoon, tea, { ...noodle, voiceAliases: ['Fried Kolo Mee', '哥罗面'] }]
const voiceRows = (text, menu = mixedMenu) => parseCounterVoiceDraft(text, menu, 'dine_in')
const compactRows = lines => lines.map(({ item, quantity, assumedQuantity, notes, orderType }) => [item?.id, quantity, assumedQuantity, notes, orderType])

test('uses explicit quantities before or after known preparation notes', () => {
  const cases = [
    ['马尼菜炒米粉不要虾一盘', 'bee-hoon', 1, '不要虾'],
    ['马尼菜炒米粉一盘不要虾', 'bee-hoon', 1, '不要虾'],
    ['一盘马尼菜炒米粉不要虾', 'bee-hoon', 1, '不要虾'],
    ['炒饭不要葱两份', 'rice', 2, '不要葱'],
    ['炒饭唔要蔥兩份', 'rice', 2, '不要葱'],
    ['冰茶少糖两杯', 'tea', 2, '少糖'],
    ['Iced Tea less sugar 2x', 'tea', 2, 'less sugar'],
    ['Fried Kolo Mee no spring onion dua', 'noodle', 2, 'no spring onion'],
    ['炒饭不要虾不要葱两份', 'rice', 2, '不要虾 · 不要葱'],
  ]
  for (const [text, id, quantity, note] of cases) {
    assert.deepEqual(compactRows(voiceRows(text)), [[id, quantity, false, note, 'dine_in']], text)
  }
})

test('keeps explicit dish boundaries and portion-scoped notes in the new word order', () => {
  assert.deepEqual(compactRows(voiceRows('炒饭不要葱两份打包，马尼菜炒米粉一盘')), [
    ['rice', 2, false, '不要葱', 'take_away'], ['bee-hoon', 1, false, '', 'dine_in'],
  ])
  assert.deepEqual(compactRows(voiceRows('哥罗面两个，其中一个不要葱')), [
    ['noodle', 1, false, '不要葱', 'dine_in'], ['noodle', 1, false, '', 'dine_in'],
  ])
  assert.deepEqual(compactRows(voiceRows('炒饭不要葱两份，其中一份不要虾')), [
    ['rice', 1, false, '不要葱 · 不要虾', 'dine_in'], ['rice', 1, false, '不要葱', 'dine_in'],
  ])
  assert.deepEqual(compactRows(voiceRows('炒饭不要葱两份再加一盘马尼菜炒米粉')), [
    ['rice', 2, false, '不要葱', 'dine_in'], ['bee-hoon', 1, false, '', 'dine_in'],
  ])
})

test('keeps all six dictated dishes and puts the final note only on the bee hoon', () => {
  const menu = [...mixedMenu,
    { id: 'kway-teow', name: '炒粿条', isAvailable: true },
    { id: 'wat-tan', name: '瓦丹河', isAvailable: true },
    { id: 'hokkien', name: '福建面', isAvailable: true },
    { id: 'manicai-rice', name: '马尼菜炒饭', isAvailable: true },
  ]
  const lines = voiceRows('炒粿条一盘、炒哥罗面一盘、瓦丹河一盘、福建面一盘、马尼菜炒饭一盘、马尼菜炒米粉不要虾一盘', menu)
  assert.deepEqual(compactRows(lines), ['kway-teow', 'noodle', 'wat-tan', 'hokkien', 'manicai-rice', 'bee-hoon']
    .map(id => [id, 1, false, id === 'bee-hoon' ? '不要虾' : '', 'dine_in']))
})

test('never guesses counts or moves notes across unclear dish boundaries', () => {
  for (const text of [
    '炒饭不要葱两份马尼菜炒米粉一盘', '炒饭不要葱两份 马尼菜炒米粉',
    '两份炒饭不要葱一盘', '炒饭两份不要葱一盘', '炒饭不要葱两份一盘',
    '炒饭不要葱两份要葱', '不要葱两份', '炒饭不要月亮两份',
    '炒饭加蛋两份', '炒饭不要葱0份', '炒饭不要葱两份打包堂食',
    '炒饭不要葱两份，我对葱过敏',
  ]) {
    const lines = voiceRows(text)
    assert(lines.some(line => line.error), text)
    assert(!lines.some(line => line.item), text)
  }
  for (const text of ['炒饭不要葱两份，其中三份不要虾', '炒饭不要葱两份，不要另外那一盘']) {
    const lines = voiceRows(text)
    assert(lines.some(line => line.error), text)
    assert(!lines.some(line => line.notes?.includes('不要虾')), text)
  }
  assert.equal(voiceRows('炒饭不要葱')[0].assumedQuantity, true)
  assert(voiceRows('炒饭不要葱两份', [{ ...rice, optionGroups: [{}] }])[0].error)
  assert(voiceRows('冰茶少糖两杯', [{ ...tea, optionGroups: [{ required: true }] }])[0].error)
  assert(voiceRows('炒饭不要葱两份', [rice, { ...rice, id: 'duplicate' }])[0].error)
})
