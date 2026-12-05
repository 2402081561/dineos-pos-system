import assert from 'node:assert/strict'
import test from 'node:test'
import { bundleHarness, findElement, hookRuntime } from './helpers/hookHarness.mjs'

test('report keeps the selected period and uses a period-neutral order count', async () => {
  const runtime = hookRuntime()
  const { Reports, fixture } = await bundleHarness(
    "export {default as Reports} from './src/pages/admin/Reports.jsx'; export {fixture} from 'report-copy-fixture'",
    runtime, {
      'report-copy-fixture': 'export const fixture = { refundsAvailable: true }',
      useCustomerLanguage: 'export default () => ({ t: (s, values) => values?.count == null ? s : s.replace("{{count}}", values.count), locale: "en-MY" })',
      useReportsAnalytics: `import { fixture } from 'report-copy-fixture'
        export default ({dateFilter}) => ({range:{label:dateFilter === 'today' ? 'Today' : 'This week'},
          analytics:{refundsAvailable:fixture.refundsAvailable,
            summary:{totalRevenue:30,refundAmount:9,netRevenue:21,totalOrders:dateFilter === 'today' ? 2 : 5, averageItemsPerOrder:2},
            salesByDay:[],statusCounts:[],salesTotals:{},topFoods:[],categoryAnalytics:[],tableAnalytics:[],
            peakHours:[],requestCounts:{},recentOrders:[]}})`,
    })
  try {
    let tree = runtime.render(Reports)
    assert.match(JSON.stringify(tree), /Showing data for.*Today/)
    assert.equal(findElement(tree, node => node.props?.label === 'Orders').props.value, 2)
    findElement(tree, node => node.type === 'button' && node.props.children === 'This week').props.onClick()
    tree = runtime.render(Reports)
    assert.match(JSON.stringify(tree), /Showing data for.*This week/)
    assert.equal(findElement(tree, node => node.props?.label === 'Orders').props.value, 5)
    assert.doesNotMatch(JSON.stringify(tree), /Today’s orders|Sales charts show gross receipts|Order distribution for this period/)
    fixture.refundsAvailable = false
    tree = runtime.render(Reports)
    assert.equal(findElement(tree, node => node.props?.label === 'Net receipts').props.value, '—')
    assert.match(JSON.stringify(tree), /Refund totals are unavailable/)
  } finally {runtime.cleanup()}
})

test('take-away QR keeps the actionable disabled warning without the static explanation', async () => {
  const runtime = hookRuntime()
  const { Card, fixture } = await bundleHarness(
    "export {default as Card} from './src/components/admin/TakeawayQrCard.jsx'; export {fixture} from 'qr-copy-fixture'",
    runtime, {
      'qr-copy-fixture': 'export const fixture = { takeawayQrEnabled:true }',
      useCustomerLanguage: 'export default () => ({ t:s => s })',
      useShopSettings: "import { fixture } from 'qr-copy-fixture'; export default () => ({ config:fixture })",
    })
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', { configurable:true, value:{ location:new URL('http://127.0.0.1:3000/admin/tables') } })
  try {
    let tree = runtime.render(Card)
    assert.ok(findElement(tree, node => node.props?.children === 'Show take-away QR'))
    assert.doesNotMatch(JSON.stringify(tree), /shared QR|No table is created|Enable take-away QR in Shop settings/)
    fixture.takeawayQrEnabled = false
    tree = runtime.render(Card)
    assert.match(JSON.stringify(tree), /Enable take-away QR in Shop settings/)
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow)
    else delete globalThis.window
    runtime.cleanup()
  }
})
