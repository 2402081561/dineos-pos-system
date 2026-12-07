import assert from 'node:assert/strict'
import test from 'node:test'
import { bundleHarness, findElement, flush, hookRuntime } from './helpers/hookHarness.mjs'
import { formatPickupTime } from '../src/utils/pickupTime.js'
import { takeawayConfirmationText, takeawayWhatsAppLink } from '../src/utils/takeawayWhatsApp.js'

test('cashier selects a pickup duration and sees the accepted order after saving', async () => {
  const runtime = hookRuntime()
  const { Queue, fixture } = await bundleHarness(`export { default as Queue } from './src/components/cashier/TakeawayAcceptanceQueue.jsx'; export { fixture } from 'takeaway-acceptance-fixture'`, runtime, {
    'takeaway-acceptance-fixture': `export const fixture = { calls: [], row: { id: 'local-order', version: 0, pickupCode: 'T001', pickupReference: 'Demo', awaitingTakeawayAcceptance: true, items: [{ id: 'rice', name: 'Rice', quantity: 2 }] } }`,
    supabaseAuthService: `import { fixture } from 'takeaway-acceptance-fixture'; export async function authenticatedApiRequest(path, options) {
      if (options.method !== 'PATCH') return { orders: [fixture.row] };
      fixture.calls.push({ path, body: options.body });
      fixture.row = { ...fixture.row, version: 1, awaitingTakeawayAcceptance: false, pickupEstimatedAt: '2026-12-06T10:45:00+08:00' };
      return { order: fixture.row };
    }`,
    useCustomerLanguage: String.raw`export default () => ({ locale: 'en-MY', t: (key, values = {}) => key.replace(/{{(\w+)}}/g, (_, name) => values[name]) })`,
  })
  const render = () => runtime.render(Queue, { enabled: true, whatsappEnabled: true })
  try {
    render(); runtime.effects(); await flush()
    const card = findElement(render(), node => node.type?.name === 'TakeawayAcceptanceCard')
    assert.equal(card.props.order.pickupCode, 'T001')
    const view = () => runtime.render(card.type, card.props)
    findElement(view(), node => node.type === 'button' && node.props.children === '45 min').props.onClick()
    assert.ok(findElement(view(), node => node.props?.children === 'Accept order'))
    findElement(view(), node => node.type === 'form').props.onSubmit({ preventDefault() {} })
    await flush()
    assert.deepEqual(fixture.calls, [{ path: '/api/v1/cashier/takeaway-acceptance/local-order', body: { minutes: 45, expectedVersion: 0 } }])
    const accepted = findElement(render(), node => node.type?.name === 'TakeawayAcceptanceCard')
    assert.equal(accepted.props.order.awaitingTakeawayAcceptance, false)
    assert.match(findElement(render(), node => node.type?.name === 'CopyWhatsAppReply').props.message, /\*T001\* is accepted\.\n\*Estimated pickup: [^*]+\*/)
    assert.ok(findElement(runtime.render(accepted.type, accepted.props), node => node.props?.children === 'Update pickup time'))
  } finally { runtime.cleanup() }
})

test('take-away messages default to English and are Chinese only on explicit selection', () => {
  const order = { pickupCode: 'T001', pickupEstimatedAt: '2026-12-06T18:45:00+08:00' }
  assert.match(takeawayConfirmationText(order), /Your take-away order \*T001\* is accepted\.\n\*Estimated pickup: [^*]+\*\nThank you!$/)
  assert.match(takeawayConfirmationText({ ...order, takeawayMessageLanguage: 'zh' }), /取餐号 \*T001\*，已接单。\n\*预计取餐时间：[^*]+\*\n谢谢！$/)
  assert.equal(takeawayConfirmationText({ ...order, pickupEstimatedAt: null }), '')
  assert.equal(takeawayWhatsAppLink('javascript:alert(1)', 'T001', 'en'), '')
  assert.equal(takeawayWhatsAppLink('60123456789', '', 'zh'), '')
})

test('pickup time is shown in shop time and includes the date if it crosses midnight', () => {
  const now = new Date('2026-12-06T23:55:00+08:00')
  assert.match(formatPickupTime('2026-12-07T00:20:00+08:00', 'en-GB', now), /7 Dec.*0:20/)
  assert.equal(formatPickupTime(null, 'en-GB', now), '')
})
