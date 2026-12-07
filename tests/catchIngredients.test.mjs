import assert from 'node:assert/strict'
import { test } from 'node:test'
import { validateStoreConfig } from '../server/src/posRules.js'
import { bundleHarness, hookRuntime, findElement } from './helpers/hookHarness.mjs'

test('restaurant mini-game setting defaults off and requires a boolean', () => {
  assert.equal(validateStoreConfig({}).miniGameEnabled, false)
  assert.equal(validateStoreConfig({ miniGameEnabled: true }).miniGameEnabled, true)
  assert.throws(() => validateStoreConfig({ miniGameEnabled: 'true' }))
})

test('direct game route only mounts the game when the restaurant enables it', async () => {
  const runtime = hookRuntime()
  const h = await bundleHarness("export {default as Game} from './src/pages/customer/CatchIngredients.jsx'; export {fixture} from './src/hooks/useShopSettings'", runtime, {
    useShopSettings: 'export const fixture={config:{miniGameEnabled:false}};export default ()=>fixture',
    useCustomerLanguage: 'export default ()=>({t:text=>text})',
  })
  const game = () => findElement(runtime.render(h.Game), n => n.type?.name === 'CatchRound')
  assert.equal(game(), null)
  h.fixture.config.miniGameEnabled = true
  const round = game()
  assert(round)
  const board = runtime.render(round.type, round.props)
  assert(findElement(board, n => n.type === 'button' && n.props.children === 'Start game'))
  assert.match(findElement(board, n => n.props?.['aria-label'] === 'Game board').props.className, /41svh/)
  h.fixture.error = 'offline'
  assert.equal(game(), null)
})

test('waiting game entry points to a pending order and disappears when disabled or ready', async () => {
  const runtime = hookRuntime()
  const { GameLink } = await bundleHarness("export {default as GameLink} from './src/components/customer/WaitingGameLink.jsx'", runtime, {
    useCustomerLanguage: 'export default ()=>({t:text=>text})',
  })
  const orders = [{ id: 'ready', status: 'ready' }, { id: 'pending', status: 'preparing' }]
  assert.equal(runtime.render(GameLink, { enabled: false, orders }), null)
  assert.equal(runtime.render(GameLink, { enabled: true, orders: orders.slice(0, 1) }), null)
  const entry = runtime.render(GameLink, { enabled: true, orders })
  assert.equal(entry.props.to, '/more/catch')
  assert.deepEqual(entry.props.state, { waitingOrderId: 'pending' })
  assert.match(JSON.stringify(entry), /Play game/)
})
