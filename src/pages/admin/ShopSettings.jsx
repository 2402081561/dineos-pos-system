import useCustomerLanguage from '../../hooks/useCustomerLanguage'
import { useState } from 'react'
import { flushSync } from 'react-dom'
import Button from '../../components/common/Button'
import SectionHeading from '../../components/common/SectionHeading'
import useShopSettings from '../../hooks/useShopSettings'
import { defaultConfig, validateStoreConfig } from '../../../server/src/posRules'
import { uploadMenuImage } from '../../services/cloudinaryService'
import ChargeSettings from '../../components/admin/ChargeSettings'

const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const sections = [
  ['shop', 'Shop & receipts'], ['ordering', 'Ordering & kitchen'],
  ['membership', 'Membership & rewards'], ['extras', 'Optional features'],
]
const inputClass = 'mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:border-orange-400'

function SettingsPanel({ id, active, children }) {
  return <section id={`settings-panel-${id}`} aria-labelledby={`settings-section-${id}`} data-settings-panel={id} hidden={!active} className="space-y-4">{children}</section>
}

export default function ShopSettings() {
  const { t: uiText } = useCustomerLanguage()

  const { settings, isLoading, error: loadError, refresh, saveSettings } = useShopSettings()
  const [section, setSection] = useState('shop')
  const [draft, setDraft] = useState(null)
  const [isSaving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const value = draft ?? settings
  const config = { ...defaultConfig, ...value.config }
  const disabled = isSaving || isLoading || uploading || Boolean(loadError)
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
      if (panel?.dataset.settingsPanel && panel.dataset.settingsPanel !== section) {
        flushSync(() => setSection(panel.dataset.settingsPanel))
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
    <SectionHeading title={uiText("Shop settings")} />
    <div role="group" aria-label={uiText('Shop settings sections')} className="surface-card grid grid-cols-2 gap-1.5 p-1.5 sm:grid-cols-4">
      {sections.map(([id, label]) => <button key={id} id={'settings-section-' + id} type="button" aria-pressed={section === id} aria-controls={'settings-panel-' + id} onClick={() => setSection(id)} className={'min-h-11 rounded-lg px-2 py-2 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 ' + (section === id ? 'bg-orange-600 text-white' : 'text-slate-600 hover:bg-slate-50')}>{uiText(label)}</button>)}
    </div>
    <form noValidate className="space-y-4" onSubmit={submit}>
      <SettingsPanel id="shop" active={section === 'shop'}>
        <fieldset disabled={disabled} className="surface-card grid gap-5 p-5 sm:grid-cols-2">
          <legend className="sr-only">{uiText("Shop and receipt details")}</legend>
          <h2 className="text-lg font-bold sm:col-span-2">{uiText("Shop & receipt details")}</h2>
          <label className="text-sm font-semibold">{uiText("Shop name")}<input className={inputClass} maxLength={80} required value={value.name} onChange={(e) => { setDraft({ ...value, name: e.target.value, config }); setSaved(false) }} /></label>
          <label className="text-sm font-semibold">{uiText("Phone")}<input className={inputClass} maxLength={40} value={config.phone} onChange={(e) => change('phone', e.target.value)} /></label>
          <label className="text-sm font-semibold sm:col-span-2">{uiText("Address")}<textarea className={inputClass} maxLength={300} rows={2} value={config.address} onChange={(e) => change('address', e.target.value)} /></label>
          <label className="text-sm font-semibold">{uiText("Logo image URL")}<input className={inputClass} type="url" placeholder={uiText("https://...")} value={config.logoUrl} onChange={(e) => change('logoUrl', e.target.value)} /><input aria-label={uiText("Upload shop logo")} className="mt-2 w-full text-xs" accept="image/*" type="file" onChange={(e) => void uploadLogo(e.target.files[0])} /></label>
          <div className="rounded-xl bg-slate-50 p-4 text-center">{config.logoUrl && <img className="mx-auto mb-2 h-20 max-w-40 object-contain" src={config.logoUrl} alt="Shop logo preview" />}<p className="font-bold">{value.name}</p><p className="whitespace-pre-line text-xs text-slate-500">{config.address}</p><p className="text-xs">{config.phone}</p></div>
          <label className="text-sm font-semibold sm:col-span-2">{uiText("Receipt footer")}<textarea className={inputClass} maxLength={300} rows={2} value={config.receiptFooter} onChange={(e) => change('receiptFooter', e.target.value)} /></label>
        </fieldset>
        <fieldset disabled={disabled} className="surface-card space-y-4 p-5">
          <legend className="sr-only">{uiText("Charges")}</legend><h2 className="text-lg font-bold">{uiText("Charges")}</h2>
          <ChargeSettings config={config} onChange={change} />
          <p className="text-xs leading-5 text-slate-500">{uiText("Charges apply to the discounted food subtotal on new orders only.")}</p>
        </fieldset>
      </SettingsPanel>
      <SettingsPanel id="ordering" active={section === 'ordering'}>
        <fieldset disabled={disabled} className="surface-card space-y-4 p-5">
          <legend className="sr-only">{uiText("QR ordering and hours")}</legend><h2 className="text-lg font-bold">{uiText("QR ordering & opening hours")}</h2>
          <label className="flex items-center gap-3 text-sm font-semibold"><input type="checkbox" checked={config.acceptingOrders} onChange={(e) => change('acceptingOrders', e.target.checked)} />{uiText("Accept customer QR orders")}</label>
          <p className="text-xs text-slate-500">{uiText("Pausing QR orders does not affect counter orders.")}</p>
          <label className="flex items-center gap-3 text-sm font-semibold"><input type="checkbox" checked={config.takeawayQrEnabled} onChange={event=>change('takeawayQrEnabled',event.target.checked)}/>{uiText('Enable separate take-away QR ordering')}</label>
          <p className="text-xs text-slate-500">{uiText('Take-away QR uses the same hours and pause switch. Find it in Tables.')}</p>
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
        </fieldset>
        <fieldset disabled={disabled} className="surface-card space-y-4 p-5">
          <legend className="sr-only">{uiText("Kitchen estimates")}</legend><h2 className="text-lg font-bold">{uiText("Kitchen estimates")}</h2>
          <div className="grid gap-4 sm:grid-cols-3">{[['kitchenCapacity', 'Portions prepared simultaneously', 20], ['preparationMinMinutes', 'Minimum minutes per portion', 120], ['preparationMaxMinutes', 'Maximum minutes per portion', 120]].map(([key, label, max]) => <label className="text-sm font-semibold" key={key}>{uiText(label)}<input className={inputClass} type="number" min="1" max={max} step="1" required value={config[key]} onChange={(event) => change(key, event.target.value)} /></label>)}</div>
          <details className="text-xs leading-5 text-slate-500"><summary className="cursor-pointer">{uiText("How kitchen estimates work")}</summary><p className="mt-1">{uiText("Estimates include received and preparing orders from all tables and the counter, for both dine-in and take-away. Ready, served and cancelled orders do not occupy the queue. This is an approximate portion-based model, not an exact time for every dish. Adjust to your kitchen's actual speed; it never marks food ready automatically.")}</p></details>
        </fieldset>
      </SettingsPanel>
      <SettingsPanel id="membership" active={section === 'membership'}>
        <fieldset disabled={disabled} className="surface-card space-y-4 p-5">
          <legend className="sr-only">{uiText('Membership and rewards')}</legend>
          <h2 className="text-lg font-bold">{uiText('Membership and rewards')}</h2>
          <label className="flex min-h-11 items-center gap-3 text-sm font-semibold"><input className="h-5 w-5 accent-orange-600" type="checkbox" checked={config.membershipEnabled} onChange={(event) => change('membershipEnabled', event.target.checked)} />{uiText('Enable membership and points')}</label>
          <p className="text-xs leading-5 text-slate-500">{uiText('When off, customers order as guests and cannot earn or redeem points. Existing memberships and points are kept.')}</p>
        </fieldset>
      </SettingsPanel>
      <SettingsPanel id="extras" active={section === 'extras'}>
        <fieldset disabled={disabled} className="surface-card divide-y divide-slate-200 px-5">
          <legend className="sr-only">{uiText('Optional features')}</legend>
          <label className="flex min-h-11 items-center justify-between gap-3 py-4 text-sm font-semibold">{uiText('Show waiting-time mini-game')}<input className="h-5 w-5 shrink-0" type="checkbox" checked={config.miniGameEnabled} onChange={(event) => change('miniGameEnabled', event.target.checked)} /></label>
          {typeof settings.cashierBrowserVoiceEnabled === 'boolean' && <div className="py-4">
            <label className="flex min-h-11 items-center justify-between gap-3 text-sm font-semibold">{uiText('Enable cashier browser voice testing')}<input className="h-5 w-5 shrink-0" type="checkbox" checked={value.cashierBrowserVoiceEnabled === true} onChange={(event) => {
              setDraft({ ...value, config, cashierBrowserVoiceEnabled: event.target.checked }); setSaved(false); setError('')
            }} /></label>
            <p className="text-xs text-slate-500">{uiText('The browser may process audio remotely. Voice only prepares a draft for staff to review.')}</p>
          </div>}
        </fieldset>
      </SettingsPanel>
      {(loadError || error) && <div role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{uiText(loadError || error)}<Button className="ml-3" variant="outline" disabled={isSaving} onClick={() => { setDraft(null); setError(''); void refresh() }}>{uiText("Reload settings")}</Button></div>}
      {saved && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{uiText("Shop settings saved.")}</p>}
      {uploading && <p role="status">{uiText("Uploading logo...")}</p>}
      <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-4">
        <Button type="submit" disabled={disabled || !draft} isLoading={isSaving}>{uiText('Save settings')}</Button>
        {draft && <><Button variant="outline" disabled={isSaving} onClick={() => { setDraft(null); setError(''); setSaved(false) }}>{uiText('Cancel changes')}</Button><span className="text-sm text-slate-500" role="status">{uiText('Unsaved changes')}</span></>}
      </div>
    </form>
  </div>
}
