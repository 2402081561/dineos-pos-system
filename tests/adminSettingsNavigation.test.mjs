import assert from 'node:assert/strict'
import test from 'node:test'
import navigation from '../src/utils/adminNavigation.js'
import { bundleHarness, findElement, hookRuntime } from './helpers/hookHarness.mjs'

test('administrative records and settings are separated without changing destinations', () => {
  assert.deepEqual(navigation.filter(item => item.group === 'Reports & records').map(item => item.to), [
    '/admin/reports', '/admin/refunds', '/admin/audit-log',
  ])
  assert.deepEqual(navigation.filter(item => item.group === 'Settings').map(item => item.to), [
    '/admin/settings', '/cashier/notifications', '/admin/account-settings',
  ])
})

async function setup() {
  const runtime = hookRuntime()
  const h = await bundleHarness(`export {default as Page} from './src/pages/admin/ShopSettings.jsx'; export {fixture} from 'settings-fixture'`, runtime, {
    'settings-fixture': `export const fixture={settings:{name:'Demo',revision:7,config:{membershipEnabled:false,miniGameEnabled:false},cashierBrowserVoiceEnabled:false},writes:[]}`,
    useShopSettings: `import {fixture} from 'settings-fixture';export default ()=>({settings:fixture.settings,saveSettings:async(...args)=>fixture.writes.push(args)})`,
    useCustomerLanguage: 'export default ()=>({t:text=>text})',
    'react-dom': 'export const flushSync=callback=>callback()',
  })
  const find = predicate => findElement(runtime.render(h.Page), predicate)
  const button = id => find(node => node.type === 'button' && node.props.id === `settings-section-${id}`)
  const panel = id => find(node => node.type?.name === 'SettingsPanel' && node.props.id === id)
  const input = (id, predicate) => findElement(panel(id), node => (node.type === 'input' || node.type === 'textarea') && predicate(node.props))
  const submit = currentTarget => find(node => node.type === 'form').props.onSubmit({ currentTarget, preventDefault() {} })
  return { runtime, fixture: h.fixture, button, panel, input, submit, find }
}

test('settings keep one draft across categories; enabling browser voice takes an explicit save', async () => {
  const h = await setup()
  try {
    assert.equal(h.button('shop').props['aria-pressed'], true)
    assert.equal(h.panel('extras').props.active, false)
    h.input('shop', props => props.maxLength === 80).props.onChange({ target: { value: 'Demo updated' } })
    h.button('extras').props.onClick()
    assert.equal(h.panel('shop').props.active, false)
    assert.equal(h.panel('extras').props.active, true)
    const voice = () => findElement(h.panel('extras'), node => node.type === 'label' && node.props.children.includes('Enable cashier browser voice testing')).props.children[1]
    assert.equal(voice().props.checked, false)
    voice().props.onChange({ target: { checked: true } })
    h.button('membership').props.onClick()
    assert.equal(h.fixture.writes.length, 0)
    await h.submit()
    const [[draft, revision]] = h.fixture.writes
    assert.equal(revision, 7)
    assert.equal(draft.name, 'Demo updated')
    assert.equal(draft.cashierBrowserVoiceEnabled, true)
    assert.equal(draft.config.membershipEnabled, false)
    assert.equal(draft.config.miniGameEnabled, false)
  } finally { h.runtime.cleanup() }
})

test('saving reveals an invalid setting even when a different category is open', async () => {
  const h = await setup()
  try {
    h.input('shop', props => props.maxLength === 80).props.onChange({ target: { value: '' } })
    h.button('membership').props.onClick()
    let reported = false
    const invalid = {
      closest: selector => selector === '[data-settings-panel]' ? { dataset: { settingsPanel: 'shop' } } : null,
      reportValidity: () => { assert.equal(h.panel('shop').props.active, true); reported = true },
    }
    await h.submit({ querySelector: () => invalid })
    assert.equal(reported, true)
    assert.equal(h.fixture.writes.length, 0)
  } finally { h.runtime.cleanup() }
})

test('settings search opens the matching category while preserving the draft', async () => {
  const h = await setup()
  try {
    h.input('shop', props => props.maxLength === 80).props.onChange({ target: { value: 'Unsaved name' } })
    const search = value => h.find(node => node.type === 'input' && node.props.type === 'search').props.onChange({ target: { value } })
    const results = () => h.find(node => node.props?.['aria-label'] === 'Settings search results')
    search('ＳＳＴ')
    assert.equal(h.panel('shop').props.active, false)
    findElement(results(), node => node.type === 'button').props.onClick()
    assert.equal(h.panel('billing').props.active, true)
    assert.equal(results(), null)
    search('nonexistent printer setup')
    assert.ok(findElement(results(), node => node.props?.children === 'No matching settings.'))
    h.button('shop').props.onClick()
    assert.equal(h.input('shop', props => props.maxLength === 80).props.value, 'Unsaved name')
    assert.equal(h.fixture.writes.length, 0)
  } finally { h.runtime.cleanup() }
})
