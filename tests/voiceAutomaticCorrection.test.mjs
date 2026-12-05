import test from 'node:test'
import assert from 'node:assert/strict'
import {parseCounterVoiceOrder} from '../src/utils/counterVoiceDraft.js'
import {buildVoiceMenu} from '../src/utils/voiceMenuMatch.js'
import {closestVoiceSound, voicePronunciations} from '../src/utils/voicePhonetics.js'

const item = (id, name, fields={}) => ({id,name,isAvailable:true,...fields})
const menu = [
  item('kolo','Fried Kolo Mee'), item('wat','Cantonese Kway Teow',{voiceAliases:['瓦丹河']}),
  item('bee-hoon','Manicai 米粉'), item('manicai-rice','Manicai 炒饭'),
  item('tea','Teh Tarik',{categoryName:'Drinks'}), item('soup','Cantonese Soup'),
]
const draft = (text, items=menu, policy) => parseCounterVoiceOrder(text,items,'dine_in',{},buildVoiceMenu(items,undefined,{correctionPolicy:policy}))
const rows = (text, items, policy) => draft(text,items,policy).lines.map(row=>[row.item?.id,row.quantity,row.notes])

for (const note of ['不要虫','不要冲','唔要蟲']) {
  test('corrects a single scoped preparation note: '+note,()=>{
    const text='两份 Fried Kolo Me、一个'+note+'。'
    assert.deepEqual(rows(text),[['kolo',1,'不要葱'],['kolo',1,'']])
    const [a,b] = draft(text).lines
    assert.deepEqual(a.corrections.map(c=>c.kind),['dish','note'])
    assert.deepEqual(b.corrections.map(c=>c.kind),['dish'])
    assert.equal(a.assumedQuantity,false)
  })
}

test('matches Chinese, Jyutping and English/Malay without a language switch',()=>{
  assert.deepEqual(rows('三份哇丹河，再加一份麻里菜米粉；dua Teh Tarick 少唐'),[
    ['wat',3,''],['bee-hoon',1,''],['tea',2,'少糖'],
  ])
  const menuWithWings=[item('wings','燒雞翼')]
  assert.notDeepEqual(voicePronunciations('小雞翼').mandarin,voicePronunciations('燒雞翼').mandarin)
  assert.equal(closestVoiceSound(voicePronunciations('小雞翼'), voicePronunciations('燒雞翼')).alignedCost,0)
  assert.deepEqual(rows('两份小雞翼', menuWithWings),[['wings',2,'']])
  assert.deepEqual(rows('Fried Kolo Mee 2'),[['kolo',2,'']])
})

test('splits a dish-first order with two adjacent spoken counts and no comma',()=>{
  const expected=[['kolo',1,'不要葱'],['kolo',1,'']]
  assert.deepEqual(rows('格罗面 两个一个不要冲'),expected)
  assert.deepEqual(rows('哥罗面两个一个不要葱。'),expected)
  assert.deepEqual(rows('哥罗面兩個其中一個唔要蟲'),expected)
  assert.deepEqual(rows('Manicai 米粉两个一个不要虫'),[['bee-hoon',1,'不要葱'],['bee-hoon',1,'']])
  for(const phrase of ['哥罗面一个两个不要葱','高楼面两个一个彪虫']) {
    const parsed=draft(phrase)
    assert(parsed.lines.some(row=>row.error),phrase)
    assert(!parsed.lines.some(row=>row.notes==='不要葱'),phrase)
  }
  const collision=draft('格罗面 两个一个不要冲',[...menu,item('nearby','葛羅麵')])
  assert(collision.lines[0].error)
  assert.deepEqual(collision.lines[0].candidates.map(row=>row.id),['kolo','nearby'])
})

test('does not pick a dish when two similar pronunciations compete, even if one is sold out',()=>{
  const other=item('other','Fried Kolo Mi',{isAvailable:false})
  const [line]=draft('两份 Fried Kolo Me',[...menu,other]).lines
  assert(line.error)
  assert.deepEqual(line.candidates.map(x=>x.id),['kolo'])
  assert(draft('两份哇丹河',[...menu,item('wat2','哇蛋河')]).lines[0].error)
  assert.deepEqual(rows('两份 Fried Kolo Mi',[...menu,{...other,isAvailable:true}]),[['other',2,'']])
})

test('a phonetic correction needs a spoken quantity and a sufficiently distinctive name',()=>{
  assert(draft('Fried Kolo Me').lines[0].error)
  assert(draft('一份蛋飯',[item('egg-rice','旦飯')]).lines[0].error)
  const differentWord='两份麻妮菜豆粉'
  assert(draft(differentWord).lines[0].error)
  assert.deepEqual(rows(differentWord,menu,'broad-probe'),[['bee-hoon',2,'']])
})

test('keeps unrelated, unscoped or medically sensitive notes unresolved',()=>{
  for(const text of ['一个不要虫','两份炒哥罗面、不要虫','两份 Fried Kolo Mee、三个不要虫',
    '两份 Fried Kolo Mee 不要下','两份 Fried Kolo Mee、一个不要虫，我对葱过敏','两份 Cantonese Soup 少唐']){
    const lines=draft(text).lines
    assert(lines.some(l=>l.error),text)
    assert(lines.every(l=>l.notes!=='不要葱'&&l.notes!=='少糖'),text)
  }
  assert.deepEqual(rows('两份 Cantonese Soup 少汤'),[['soup',2,'少汤']])
})

test('prompt echo and conversation cannot yield even a partial automatic row',()=>{
  for(const text of ['菜单词汇：Fried Kolo Mee、Manicai 米粉、Manicai 米粉、Manicai 米粉',
    'Manicai 米粉、Manicai 米粉、Manicai 米粉、两份 Fried Kolo Mee',
    'Fried Kolo Mee、Manicai 米粉、Teh Tarik',
    '我跟小阿姨讲你做这个系统，等下很好玩。两份 Fried Kolo Mee。',
    'I think I told them two Fried Kolo Mee. Two Fried Kolo Mee.',
  ]) {
    const lines=draft(text).lines
    assert(lines.some(l=>l.error),text)
    assert(!lines.some(l=>l.item),text)
  }
  assert.deepEqual(rows('两份 Fried Kolo Mee、两份 Manicai 米粉、两杯 Teh Tarik'),[
    ['kolo',2,''],['bee-hoon',2,''],['tea',2,''],
  ])
})

test('does not invent configured options or reassign numeric values in exact menu names',()=>{
  const itemWithOptions=item('wat','Cantonese Kway Teow',{voiceAliases:['瓦丹河'], optionGroups:[{id:'noodle-type'}]})
  assert.match(draft('一份哇丹河',[itemWithOptions]).lines[0].error,/needs manual options/u)
  assert.deepEqual(rows('两份 House Set 7',[item('set','House Set 7')]),[['set',2,'']])
})
