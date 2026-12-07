import { test } from 'node:test'
import assert from 'node:assert/strict'
import { tryAutoClearPaidVisit } from '../src/autoClearTable.js'
import { validateStoreConfig } from '../src/posRules.js'

function fixture({ config = {}, paid = true, finished = true, physical = true, active = true, locked = false } = {}) {
  const calls = []
  const warnings = []
  const client = { async query(sql, args) {
    calls.push({ sql, args })
    if (sql.includes('FROM shop_settings')) return { rows: [{ config }] }
    if (sql.includes('FROM restaurant_tables')) return { rowCount: Number(physical), rows: [{ id: 'table' }] }
    if (sql.includes('FOR UPDATE') && sql.includes('FROM table_sessions')) return { rowCount: Number(active) }
    if (sql.includes('AS finished')) return { rows: [{ paid, finished }] }
    if (locked && sql.startsWith('UPDATE customer_sessions')) throw Error('locked')
    return { rows: [] }
  } }
  return { calls, warnings, run: () => tryAutoClearPaidVisit(client, 'visit', message => warnings.push(message)) }
}

test('auto-clear defaults on, accepts explicit off, and rejects non-booleans', async () => {
  assert.equal(validateStoreConfig({}).autoClearPaidTables, true)
  assert.equal(validateStoreConfig({ autoClearPaidTables: false }).autoClearPaidTables, false)
  assert.throws(() => validateStoreConfig({ autoClearPaidTables: 'false' }))
  const f = fixture({ config: { autoClearPaidTables: false } })
  assert.equal(await f.run(), false)
  assert.equal(f.calls.some(({ sql }) => sql.includes('FROM restaurant_tables')), false)
})

test('only completes the exact active physical visit; checks full payment and handoff', async () => {
  const f = fixture()
  assert.equal(await f.run(), true)
  const check = f.calls.find(({ sql }) => sql.includes('AS finished'))
  assert.match(check.sql, /paid_quantity < quantity/)
  assert.match(check.sql, /status = 'served'/)
  assert.deepEqual(check.args, ['visit', true])
  assert.equal(f.calls.filter(({ sql }) => sql.startsWith('UPDATE')).length, 2)
  assert(f.calls.filter(({ sql }) => sql.startsWith('UPDATE')).every(({ args }) => args[0] === 'visit'))
  assert.equal(f.calls.at(-1).sql, 'COMMIT')

  const noHandoff = fixture({ config: { requireHandoffConfirmation: false } })
  assert.equal(await noHandoff.run(), true)
  assert.deepEqual(noHandoff.calls.find(({ sql }) => sql.includes('AS finished')).args, ['visit', false])
})

test('keeps unfinished, empty, walk-in and old visits unchanged', async () => {
  for (const options of [{ finished: false }, { paid: false }, { physical: false }, { active: false }]) {
    const f = fixture(options)
    assert.equal(await f.run(), false)
    assert(!f.calls.some(({ sql }) => sql.startsWith('UPDATE')))
  }
})

test('auto-clear failure rolls back cleanup and does not throw into an already paid receipt', async () => {
  const f = fixture({ locked: true })
  assert.equal(await f.run(), false)
  assert.equal(f.calls.at(-1).sql, 'ROLLBACK')
  assert.equal(f.warnings.length, 1)
})
