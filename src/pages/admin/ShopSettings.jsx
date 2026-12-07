import useCustomerLanguage from '../../hooks/useCustomerLanguage'
import { useState } from 'react'
import { flushSync } from 'react-dom'
import { Link } from 'react-router-dom'
import Button from '../../components/common/Button'
import SectionHeading from '../../components/common/SectionHeading'
import useShopSettings from '../../hooks/useShopSettings'
import { defaultConfig, validateStoreConfig } from '../../../server/src/posRules'
import { uploadMenuImage } from '../../services/cloudinaryService'
import ChargeSettings from '../../components/admin/ChargeSettings'

const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const sections = [
  ['shop', 'Shop', 'M3 9h18l-2-5H5L3 9v11h18V9M9 20v-7h6v7', ['Shop name', 'Phone', 'Address', 'Logo image URL', 'Accept customer QR orders']],
  ['ordering', 'Ordering & kitchen', 'M7 15v-3a4 4 0 1 1 2-7 4 4 0 0 1 6 0 4 4 0 1 1 2 7v3H7Zm0 0v4h10v-4', ['QR ordering & opening hours', 'Edit opening hours', 'Enable separate take-away QR ordering', 'Take-away WhatsApp number', 'Food handoff', 'Kitchen estimates']],
  ['billing', 'Payments & tax', 'M3 6h18v12H3zM3 10h18M7 15h4', ['Service charge', 'SST', 'Charges']],
  ['receipts', 'Receipts', 'M6 3h12v18l-3-2-3 2-3-2-3 2V3zM9 8h6m-6 4h6', ['Receipt footer']],
  ['notifications', 'Notifications', 'M6 17h12l-2-3V9a4 4 0 0 0-8 0v5l-2 3Zm4 3h4', ['Order notifications', 'Telegram', 'Take-away']],
  ['membership', 'Membership & rewards', 'M16 20H4v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2ZM10 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm9 0v6m-3-3h6', ['Enable membership and points']],
  ['extras', 'Optional features', 'M12 3v18M3 12h18m-3-7 1 1m-14 12 1 1m12 0 1-1M5 5l1 1', ['Show waiting-time mini-game', 'Enable cashier browser voice testing', 'Microphone']],
]
const inputClass = 'mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:border-orange-400'
const browserVoiceSearchKeys = new Set(['Enable cashier browser voice testing', 'Microphone'])

function SettingIcon({ path }) {
  return <svg aria-hidden="true" className="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={path} /></svg>
}

function Switch(props) {
  return <span className="relative inline-flex h-7 w-12 shrink-0 items-center">
    <input type="checkbox" role="switch" className="peer sr-only" {...props} />
    <span aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-full bg-slate-400 transition-colors peer-checked:bg-orange-600 peer-focus-visible:ring-2 peer-focus-visible:ring-orange-500 peer-focus-visible:ring-offset-2 peer-disabled:opacity-50" />
    <span aria-hidden="true" className="pointer-events-none absolute left-1 h-5 w-5 rounded-full bg-white shadow-sm transition-transform peer-checked:translate-x-5" />
  </span>
}

function SettingsPanel({ id, active, children }) {
  return <section id={`settings-panel-${id}`} aria-labelledby={`settings-section-${id}`} data-settings-panel={id} hidden={!active} className="min-w-0 space-y-4">{children}</section>
}

export default function ShopSettings() {
  const { t: uiText } = useCustomerLanguage()

  const { settings, isLoading, error: loadError, refresh, saveSettings } = useShopSettings()
  const [section, setSection] = useState('shop')
  const [search, setSearch] = useState('')
  const [draft, setDraft] = useState(null)
  const [isSaving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const value = draft ?? settings
  const config = { ...defaultConfig, ...value.config }
  const disabled = isSaving || isLoading || uploading || Boolean(loadError)
  const searchText = search.normalize('NFKC').trim().toLowerCase()
  const matchingSections = searchText ? sections.flatMap(([id, label, icon, keywords]) => {
    const labels = keywords.filter(key => typeof settings.cashierBrowserVoiceEnabled === 'boolean' || !browserVoiceSearchKeys.has(key))
    const matched = [label, ...labels].filter(key => [key, uiText(key)].some(text => text.normalize('NFKC').toLowerCase().includes(searchText)))
    return matched.length > 0 ? [{ id, label, icon, matched: matched.filter(key => key !== label) }] : []
  }) : []
  function selectSection(id) {
    setSearch('')
    setSection(id)
  }
  function change(key, next) {
    setDraft({ ...value, config: { ...config, [key]: next } })
    setSaved(false); setError('')
  }
  async function submit(event) {
    event.preventDefault()
    if (disabled || !draft) return
    // Validate the whole draft even when an invalid field is in another panel.
    const invalid = event.currentTarget?.querySelector('input:invalid, select:invalid, textarea:invalid')
    if (invalid) {
      const panel = invalid.closest('[data-settings-panel]')
      if (panel?.dataset.settingsPanel && (searchText || panel.dataset.settingsPanel !== section)) {
        flushSync(() => selectSection(panel.dataset.settingsPanel))
      }
      const details = invalid.closest('details')
      if (details) details.open = true
      invalid.reportValidity()
      return
    }
    setSaving(true); setError(''); setSaved(false)
    try {
      const next = { ...draft, config: validateStoreConfig(draft.config) }
      await saveSettings(next, draft.revision)
      setDraft(null); setSaved(true)
    } catch (saveError) { setError(saveError.message) }
    finally { setSaving(false) }
  }
  async function uploadLogo(file) {
    if (!file) return
    setUploading(true); setError('')
    try { change('logoUrl', await uploadMenuImage(file)) }
    catch (uploadError) { setError(uploadError.message || 'Logo upload failed.') }
    finally { setUploading(false) }
  }
  return <div className="mx-auto max-w-5xl space-y-5">
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <SectionHeading title={uiText('Shop settings')} />
      <label className="flex min-h-11 min-w-0 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-slate-500 focus-within:ring-2 focus-within:ring-orange-400 sm:w-72 lg:w-80">
        <SettingIcon path="M18 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 5 5" />
        <input type="search" aria-label={uiText('Search settings')} placeholder={uiText('Search settings, e.g. SST or voice')} value={search} onChange={event => setSearch(event.target.value)} className="min-w-0 flex-1 bg-transparent py-2 text-sm text-slate-900 outline-none" />
      </label>
    </div>
    <form noValidate className="grid items-start gap-4 md:grid-cols-[11rem_minmax(0,1fr)] xl:grid-cols-[13rem_minmax(0,1fr)]" onSubmit={submit}>
      <div role="group" aria-label={uiText('Shop settings sections')} className="grid grid-cols-2 gap-1 rounded-2xl bg-slate-100 p-1.5 md:sticky md:top-24 md:grid-cols-1 md:bg-transparent md:p-0">
        {sections.map(([id, label, icon]) => {
          const selected = section === id && !searchText
          return <button key={id} id={'settings-section-' + id} type="button" aria-pressed={selected} aria-controls={'settings-panel-' + id} onClick={() => selectSection(id)} className={`flex min-h-11 min-w-0 items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-500 md:gap-3 ${selected ? 'border border-orange-200 bg-white text-orange-700 shadow-sm' : 'border border-transparent text-slate-600 hover:bg-white/70'}`}><SettingIcon path={icon} /><span>{uiText(label)}</span></button>
        })}
      </div>
      <div className="min-w-0 space-y-4">
      {searchText && <section aria-label={uiText('Settings search results')} className="surface-card space-y-2 p-4 sm:p-5">
        <h2 className="text-base font-bold">{uiText('Settings search results')}</h2>
        {matchingSections.length === 0 && <p role="status" className="text-sm text-slate-500">{uiText('No matching settings.')}</p>}
        {matchingSections.map(({id, label, icon, matched}) => <button key={id} type="button" onClick={() => selectSection(id)} className="flex min-h-11 w-full items-center gap-3 rounded-xl border border-slate-200 px-3 py-2 text-left hover:border-orange-300">
          <SettingIcon path={icon} /><span className="min-w-0"><span className="block text-sm font-semibold">{uiText(label)}</span>{matched.length > 0 && <span className="block text-xs text-slate-500">{matched.map(key => uiText(key)).join(' · ')}</span>}</span>
        </button>)}
      </section>}
      <SettingsPanel id="shop" active={!searchText && section === 'shop'}>
        <fieldset disabled={disabled} className="surface-card px-5">
          <legend className="sr-only">{uiText('Shop status')}</legend>
          <h2 className="py-4 text-lg font-bold">{uiText('Shop status')}</h2>
          <label className="flex items-center justify-between gap-4 border-t border-slate-200 py-4">
            <span><span className="block text-sm font-semibold">{uiText('Accept customer QR orders')}</span><span className="mt-1 block text-xs text-slate-500">{uiText('Pausing QR orders does not affect counter orders.')}</span></span>
            <Switch checked={config.acceptingOrders} onChange={event => change('acceptingOrders', event.target.checked)} />
          </label>
        </fieldset>
        <fieldset disabled={disabled} className="surface-card grid gap-5 p-5 sm:grid-cols-2">
          <legend className="sr-only">{uiText("Shop details")}</legend>
          <h2 className="text-lg font-bold sm:col-span-2">{uiText("Shop details")}</h2>
          <label className="text-sm font-semibold">{uiText("Shop name")}<input className={inputClass} maxLength={80} required value={value.name} onChange={(e) => { setDraft({ ...value, name: e.target.value, config }); setSaved(false) }} /></label>
          <label className="text-sm font-semibold">{uiText("Phone")}<input className={inputClass} maxLength={40} value={config.phone} onChange={(e) => change('phone', e.target.value)} /></label>
          <label className="text-sm font-semibold sm:col-span-2">{uiText("Address")}<textarea className={inputClass} maxLength={300} rows={2} value={config.address} onChange={(e) => change('address', e.target.value)} /></label>
          <label className="text-sm font-semibold">{uiText("Logo image URL")}<input className={inputClass} type="url" placeholder={uiText("https://...")} value={config.logoUrl} onChange={(e) => change('logoUrl', e.target.value)} /><input aria-label={uiText("Upload shop logo")} className="mt-2 w-full text-xs" accept="image/*" type="file" onChange={(e) => void uploadLogo(e.target.files[0])} /></label>
          <div className="rounded-xl bg-slate-50 p-4 text-center">{config.logoUrl && <img className="mx-auto mb-2 h-20 max-w-40 object-contain" src={config.logoUrl} alt="Shop logo preview" />}<p className="font-bold">{value.name}</p><p className="whitespace-pre-line text-xs text-slate-500">{config.address}</p><p className="text-xs">{config.phone}</p></div>
        </fieldset>
      </SettingsPanel>
      <SettingsPanel id="billing" active={!searchText && section === 'billing'}>
        <fieldset disabled={disabled} className="surface-card space-y-4 p-5">
          <legend className="sr-only">{uiText("Charges")}</legend><h2 className="text-lg font-bold">{uiText("Charges")}</h2>
          <ChargeSettings config={config} onChange={change} />
          <p className="text-xs leading-5 text-slate-500">{uiText("Charges apply to the discounted food subtotal on new orders only.")}</p>
        </fieldset>
      </SettingsPanel>
      <SettingsPanel id="receipts" active={!searchText && section === 'receipts'}>
        <fieldset disabled={disabled} className="surface-card space-y-4 p-5">
          <legend className="sr-only">{uiText('Receipt details')}</legend>
          <h2 className="text-lg font-bold">{uiText('Receipt details')}</h2>
          <label className="block text-sm font-semibold">{uiText("Receipt footer")}<textarea className={inputClass} maxLength={300} rows={2} value={config.receiptFooter} onChange={(e) => change('receiptFooter', e.target.value)} /></label>
        </fieldset>
      </SettingsPanel>
      <SettingsPanel id="notifications" active={!searchText && section === 'notifications'}>
        <div className="surface-card space-y-4 p-5">
          <h2 className="text-lg font-bold">{uiText('Order notifications')}</h2>
          <Link to="/cashier/notifications" className="inline-flex min-h-11 items-center rounded-xl border border-slate-200 px-3 text-sm font-semibold text-orange-700 hover:border-orange-300">{uiText('Open device notification settings')}</Link>
        </div>
      </SettingsPanel>
      <SettingsPanel id="ordering" active={!searchText && section === 'ordering'}>
        <fieldset disabled={disabled} className="surface-card space-y-4 p-5">
          <legend className="sr-only">{uiText("QR ordering and hours")}</legend><h2 className="text-lg font-bold">{uiText("QR ordering & opening hours")}</h2>
          <label className="flex items-center gap-3 text-sm font-semibold"><input type="checkbox" checked={config.takeawayQrEnabled} onChange={event=>change('takeawayQrEnabled',event.target.checked)}/>{uiText('Enable separate take-away QR ordering')}</label>
          <p className="text-xs text-slate-500">{uiText('Take-away QR uses the same hours and pause switch. Find it in Tables.')}</p>
          <label className="block max-w-sm text-sm font-semibold">{uiText('Take-away WhatsApp number')} <span className="font-normal text-slate-500">{uiText('(optional)')}</span>
            <input className={inputClass} type="tel" autoComplete="off" maxLength={32} value={config.takeawayWhatsAppNumber} onChange={event => change('takeawayWhatsAppNumber', event.target.value)} placeholder="+60 1X XXX XXXX" />
          </label>
          <p className="text-xs text-slate-500">{uiText('Use a shop number you want customers to see. Leave blank to hide the WhatsApp shortcut.')}</p>
          <label className="flex items-center gap-3 text-sm font-semibold"><input type="checkbox" checked={config.enforceOpeningHours} onChange={(e) => change('enforceOpeningHours', e.target.checked)} />{uiText("Only accept QR orders during opening hours")}</label>
          <details open={config.enforceOpeningHours || undefined} className="rounded-xl border border-slate-200 p-3">
            <summary className="cursor-pointer py-1 text-sm font-semibold">{uiText('Edit opening hours')}</summary>
            <p className="mb-2 mt-2 text-xs text-slate-500">{uiText("Malaysia time. An earlier closing time means the following day.")}</p>
            <div className="space-y-2">{config.openingHours.map((entry, day) => {
              const setHours = (patch) => change('openingHours', config.openingHours.map((row, index) => index === day ? { ...row, ...patch } : row))
              return <div className="grid grid-cols-2 items-center gap-2 rounded-xl bg-slate-50 p-3 md:grid-cols-[minmax(5rem,1fr)_minmax(4.5rem,0.8fr)_minmax(0,1fr)_minmax(0,1fr)]" key={day}>
                <strong className="text-sm">{uiText(days[day])}</strong>
                <label className="text-xs"><input className="mr-2" type="checkbox" checked={entry.closed} onChange={(event) => setHours({ closed: event.target.checked })} />{uiText('Closed')}</label>
                {[['open', 'Opens at'], ['close', 'Closes at']].map(([key, label]) => <label className="min-w-0 text-xs text-slate-500" key={key}>
                  {uiText(label)}
                  <input aria-label={`${uiText(days[day])} · ${uiText(label)}`} className={inputClass} type="time" required disabled={entry.closed} value={entry[key]} onChange={(event) => setHours({ [key]: event.target.value })} />
                </label>)}
              </div>
            })}</div>
          </details>
        </fieldset>
        <fieldset disabled={disabled} className="surface-card space-y-4 p-5">
          <legend className="sr-only">{uiText('Food handoff')}</legend><h2 className="text-lg font-bold">{uiText('Food handoff')}</h2>
          <label className="flex items-center gap-3 text-sm font-semibold"><input type="checkbox" checked={config.requireHandoffConfirmation} onChange={(e) => change('requireHandoffConfirmation', e.target.checked)} />{uiText('Require staff to confirm served or collected')}</label>
          <p className="text-xs leading-5 text-slate-500">{uiText('When off, ready and paid tables can be cleared without recording handoff. Applies to current and future visits.')}</p>
          <label className="flex items-center justify-between gap-3 border-t border-slate-200 pt-3 text-sm font-semibold">
            {uiText('Automatically clear paid tables')}<Switch checked={config.autoClearPaidTables} onChange={event => change('autoClearPaidTables', event.target.checked)} />
          </label>
          <p className="text-xs text-slate-500">{uiText('Clears only after the whole table is paid and food is finished. Payment and order history are kept.')}</p>
        </fieldset>
        <fieldset disabled={disabled} className="surface-card space-y-4 p-5">
          <legend className="sr-only">{uiText("Kitchen estimates")}</legend><h2 className="text-lg font-bold">{uiText("Kitchen estimates")}</h2>
          <div className="grid gap-4 sm:grid-cols-3">{[['kitchenCapacity', 'Portions prepared simultaneously', 20], ['preparationMinMinutes', 'Minimum minutes per portion', 120], ['preparationMaxMinutes', 'Maximum minutes per portion', 120]].map(([key, label, max]) => <label className="text-sm font-semibold" key={key}>{uiText(label)}<input className={inputClass} type="number" min="1" max={max} step="1" required value={config[key]} onChange={(event) => change(key, event.target.value)} /></label>)}</div>
          <details className="text-xs leading-5 text-slate-500"><summary className="cursor-pointer">{uiText("How kitchen estimates work")}</summary><p className="mt-1">{uiText("Estimates include received and preparing orders from all tables and the counter, for both dine-in and take-away. Ready, served and cancelled orders do not occupy the queue. This is an approximate portion-based model, not an exact time for every dish. Adjust to your kitchen's actual speed; it never marks food ready automatically.")}</p></details>
        </fieldset>
      </SettingsPanel>
      <SettingsPanel id="membership" active={!searchText && section === 'membership'}>
        <fieldset disabled={disabled} className="surface-card space-y-4 p-5">
          <legend className="sr-only">{uiText('Membership and rewards')}</legend>
          <h2 className="text-lg font-bold">{uiText('Membership and rewards')}</h2>
          <label className="flex min-h-11 items-center gap-3 text-sm font-semibold"><input className="h-5 w-5 accent-orange-600" type="checkbox" checked={config.membershipEnabled} onChange={(event) => change('membershipEnabled', event.target.checked)} />{uiText('Enable membership and points')}</label>
          <p className="text-xs leading-5 text-slate-500">{uiText('When off, customers order as guests and cannot earn or redeem points. Existing memberships and points are kept.')}</p>
        </fieldset>
      </SettingsPanel>
      <SettingsPanel id="extras" active={!searchText && section === 'extras'}>
        <fieldset disabled={disabled} className="surface-card divide-y divide-slate-200 px-5">
          <legend className="sr-only">{uiText('Optional features')}</legend>
          <label className="flex min-h-11 items-center justify-between gap-3 py-4 text-sm font-semibold">{uiText('Show waiting-time mini-game')}<Switch checked={config.miniGameEnabled} onChange={(event) => change('miniGameEnabled', event.target.checked)} /></label>
          {typeof settings.cashierBrowserVoiceEnabled === 'boolean' && <div className="py-4">
            <label className="flex min-h-11 items-center justify-between gap-3 text-sm font-semibold">{uiText('Enable cashier browser voice testing')}<Switch checked={value.cashierBrowserVoiceEnabled === true} onChange={(event) => {
              setDraft({ ...value, config, cashierBrowserVoiceEnabled: event.target.checked }); setSaved(false); setError('')
            }} /></label>
            <p className="text-xs text-slate-500">{uiText('The browser may process audio remotely. Voice only prepares a draft for staff to review.')}</p>
          </div>}
        </fieldset>
      </SettingsPanel>
      {(loadError || error) && <div role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{uiText(loadError || error)}<Button className="ml-3" variant="outline" disabled={isSaving} onClick={() => { setDraft(null); setError(''); void refresh() }}>{uiText("Reload settings")}</Button></div>}
      {saved && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{uiText("Shop settings saved.")}</p>}
      {uploading && <p role="status">{uiText("Uploading logo...")}</p>}
      </div>
      <div className="surface-card sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-10 flex flex-wrap items-center gap-2 border border-slate-200 bg-white px-3 py-2 md:col-span-2 lg:bottom-0">
        <Button type="submit" disabled={disabled || !draft} isLoading={isSaving}>{uiText('Save all settings')}</Button>
        {draft && <><Button variant="outline" disabled={isSaving} onClick={() => { setDraft(null); setError(''); setSaved(false) }}>{uiText('Cancel changes')}</Button><span className="text-sm text-slate-500" role="status">{uiText('Unsaved changes')}</span></>}
      </div>
    </form>
  </div>
}
