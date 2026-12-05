import test from 'node:test'
import assert from 'node:assert/strict'
import { validateMenuVoiceAliases } from '../server/src/menuVoiceAliases.js'
import { parseCounterVoiceOrder } from '../src/utils/counterVoiceDraft.js'
import { buildVoiceMenu, matchVoiceDish, voiceMenuVocabulary } from '../src/utils/voiceMenuMatch.js'
import { mandarinSoundKey } from '../src/utils/voicePhonetics.js'
import { browserVoiceProvider, CANTONESE_VOICE_LANGUAGE, voiceTranscripts } from '../src/utils/voiceTranscription.js'
import { voiceCases, voiceMenu } from './helpers/malaysianVoiceCases.mjs'

const index = buildVoiceMenu(voiceMenu, mandarinSoundKey)
for (const [phrase, table, expected, choices, candidates] of voiceCases) {
  test(`Malaysian transcript: ${phrase}`, () => {
    const parsed = parseCounterVoiceOrder(phrase, voiceMenu, 'dine_in', choices, index)
    assert.equal(parsed.tableNumber, table)
    if (expected === null) {
      assert.ok(parsed.lines.some(line => line.error), 'Uncertain or invalid text must not be addable as a complete draft.')
      if (candidates) assert.deepEqual(parsed.lines.find(line => line.error).candidates?.map(item => item.id) ?? [], candidates)
      return
    }
    assert.deepEqual(parsed.lines.map(line => [line.item?.id, line.quantity, line.notes, line.orderType]), expected.map(([id, qty, notes = '', type = 'dine_in']) => [id, qty, notes, type]))
    if (phrase.startsWith('加单')) assert.equal(parsed.intent, 'addition')
  })
}

test('alias payloads reject duplicates and preserve omission for old clients', () => {
  assert.equal(validateMenuVoiceAliases(undefined), undefined)
  assert.deepEqual(validateMenuVoiceAliases(['  Kolo   Mee ', '哥罗面']), ['Kolo Mee', '哥罗面'])
  assert.deepEqual(validateMenuVoiceAliases([]), [])
  assert.throws(() => validateMenuVoiceAliases(['Kolo Mee', 'kolo-mee']), /duplicate/)
  assert.throws(() => validateMenuVoiceAliases({ alias: 'kolo mee' }))
  assert.throws(() => validateMenuVoiceAliases(['a'.repeat(81)]))
})

test('recognizes separately approved aliases inside old packed menu rows', () => {
  const noodles = { id: 'noodles', name: 'Fried Kolo Mee', isAvailable: true, voiceAliases: [' 炒Kolo面 ｜ 炒kolomee | Kolo goreng '] }
  const packed = buildVoiceMenu([noodles], mandarinSoundKey)
  for (const alias of ['炒Kolo面', '炒kolomee', 'Kolo goreng']) {
    assert.equal(matchVoiceDish(alias, packed).automatic, true)
    assert(voiceMenuVocabulary([noodles]).includes(alias))
  }
  assert(!voiceMenuVocabulary([noodles]).some(alias => /[|｜]/u.test(alias)))
  const draft = parseCounterVoiceOrder('炒Kolo面不要萝卜', [noodles], 'dine_in', {}, packed)
  assert.equal(draft.lines[0].item.id, noodles.id)
  assert.equal(draft.lines[0].notes, '不要萝卜')
  assert.equal(draft.lines[0].assumedQuantity, true)
  const conflicting = { ...noodles, id: 'other', name: 'Noodles special', voiceAliases: [{ text: 'Mi istimewa | 炒Kolo面' }] }
  const match = matchVoiceDish('炒Kolo面', buildVoiceMenu([noodles, conflicting], mandarinSoundKey))
  assert.equal(match.automatic, false)
  assert.deepEqual(match.entries.map(item => item.id), ['noodles', 'other'])
  assert.equal(matchVoiceDish('炒菠萝面', packed).automatic, false)
})

test('Wat Tan Hor is suggested for Cantonese Kway Teow if no explicit match exists', () => {
  const menu = voiceMenu.filter(item => item.id !== 'wat')
  const result = matchVoiceDish('瓦丹河', buildVoiceMenu(menu))
  assert.equal(result.automatic, false)
  assert.deepEqual(result.entries.map(item => item.id), ['cantonese'])
  assert.equal(matchVoiceDish('瓦丹河', index).entries[0].id, 'wat')
  assert.deepEqual(matchVoiceDish('菠萝蜜', buildVoiceMenu(menu)).entries, [])
})

test('browser capability checks send no menu hints by default', () => {
  class Recognition { phrases = [] }
  class Phrase { constructor(text, boost) { Object.assign(this, { text, boost }) } }
  const provider = browserVoiceProvider({ SpeechRecognition: Recognition, SpeechRecognitionPhrase: Phrase })
  const plain = provider.create({ language: 'ms-MY', menu: voiceMenu })
  assert.equal(plain.recognition.lang, 'ms-MY')
  assert.equal(plain.recognition.continuous, false)
  assert.equal(plain.hintsActive, false)
  assert.equal(plain.recognition.phrases.length, 0)
  assert.equal(provider.create({ language: CANTONESE_VOICE_LANGUAGE, menu: voiceMenu }).recognition.lang, 'yue-Hant-HK')
  const withHints = provider.create({ language: 'zh-CN', menu: voiceMenu, useHints: true })
  assert.equal(withHints.hintsActive, true)
  assert.ok(withHints.recognition.phrases.some(phrase => phrase.text === 'Wat Tan Hor'))
  assert.ok(!voiceMenuVocabulary(voiceMenu).includes('Kaya Toast'))
  assert.equal(browserVoiceProvider({}).available, false)
  assert.deepEqual(voiceTranscripts({ results: [[{ transcript: ' Kolo mee ' }, { transcript: 'Kolo mi' }]] }), ['Kolo mee', 'Kolo mi'])
})
