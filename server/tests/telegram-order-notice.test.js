import test from 'node:test'
import assert from 'node:assert/strict'
import { createTelegramOrderNotice } from '../src/telegramOrderNotice.js'

const env = { TELEGRAM_BOT_TOKEN: '123:fake_token', TELEGRAM_ORDER_CHAT_ID: '456', TELEGRAM_ORDER_NOTICES_ENABLED: 'true' }
const order = { tableOrderNumber: 2, grandTotal: '18.00', email: 'private@example.invalid' }

test('sends a minimal audible order notice without paid broadcasting', async () => {
  let payload
  const notify = createTelegramOrderNotice({ env, fetchImpl: async (_, request) => {
    payload = JSON.parse(request.body)
    return { ok: true, json: async () => ({ ok: true }) }
  } })
  await notify(order, { tableNumber: 8 }, [
    { name: '炒哥罗面', quantity: 2, notes: '不要辣\n<b>不要葱</b> & 不要蒜', optionSnapshot: [{ groupName: '加料', options: [{ label: '加蛋' }] }] },
    { name: '菠菜', quantity: 1 },
  ])
  assert.deepEqual(payload, {
    chat_id: '456',
    text: '🔔 <b>新订单 · NEW ORDER</b>\n<b>Table 8 · #2</b>\n\n<b>2× 炒哥罗面</b>\n    ↳ Options: 加蛋\n    ↳ <b>Note:</b> 不要辣 &lt;b&gt;不要葱&lt;/b&gt; &amp; 不要蒜\n\n<b>1× 菠菜</b>\n\n<b>TOTAL · RM 18.00</b>',
    parse_mode: 'HTML',
    link_preview_options: { is_disabled: true },
    disable_notification: false,
    allow_paid_broadcast: false,
  })
})

test('is off by default and contains failures without leaking secrets', async () => {
  const warnings = []
  const fetchImpl = async () => { throw new Error(env.TELEGRAM_BOT_TOKEN) }
  const warn = message => warnings.push(message)
  await createTelegramOrderNotice({ env: {}, fetchImpl, warn })(order)
  assert.deepEqual(warnings, [])
  await createTelegramOrderNotice({ env, fetchImpl, warn })(order)
  assert.deepEqual(warnings, ['Telegram order notice could not be sent.'])
})
