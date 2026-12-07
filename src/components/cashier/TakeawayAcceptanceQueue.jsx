import { useEffect, useRef, useState } from 'react'
import useCustomerLanguage from '../../hooks/useCustomerLanguage'
import { authenticatedApiRequest } from '../../services/supabaseAuthService'
import { watchPoll } from '../../utils/pollSubscription'
import { formatPickupTime } from '../../utils/pickupTime'
import { takeawayConfirmationText } from '../../utils/takeawayWhatsApp'
import Button from '../common/Button'
import OptionSummary from '../common/OptionSummary'

const endpoint = '/api/v1/cashier/takeaway-acceptance'

function CopyWhatsAppReply({ message }) {
  const { t } = useCustomerLanguage()
  const [state, setState] = useState('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(message)
      setState('copied')
    } catch {
      setState('manual')
    }
  }
  return <div className="space-y-1.5">
    <Button type="button" variant="outline" onClick={() => void copy()}>{t('Copy WhatsApp reply')}</Button>
    {state === 'copied' && <p role="status" className="text-xs text-slate-600">{t('Copied. Paste it into the customer’s WhatsApp chat and send.')}</p>}
    {state === 'manual' && <label className="block text-xs text-slate-600">{t('Copy this message to WhatsApp.')}<textarea readOnly rows={3} className="mt-1 block w-full rounded-lg border bg-white p-2 text-sm" onFocus={event => event.currentTarget.select()} value={message} /></label>}
  </div>
}

function TakeawayAcceptanceCard({ order, blocked, busy, onSave, whatsappEnabled }) {
  const { t, locale } = useCustomerLanguage()
  const [minutes, setMinutes] = useState('20')
  const awaiting = order.awaitingTakeawayAcceptance
  const time = formatPickupTime(order.pickupEstimatedAt, locale)
  const reply = whatsappEnabled && !awaiting ? takeawayConfirmationText(order) : ''
  return <article className={`space-y-3 rounded-xl border p-4 ${awaiting ? 'border-orange-200 bg-orange-50/60' : 'border-slate-200 bg-white'}`}>
    <header className="flex flex-wrap items-baseline justify-between gap-2">
      <h3 className="font-bold text-slate-900">{order.pickupCode} <span className="ml-1 break-words text-sm font-medium text-slate-600">{order.pickupReference}</span></h3>
      <p className="text-xs font-bold text-orange-800">{awaiting ? t('Awaiting shop confirmation') : t('Estimated pickup: {{time}}', { time })}</p>
    </header>
    <ul className="space-y-1 text-sm text-slate-800">{order.items.map(item => <li key={item.id}><span className="font-semibold">{item.quantity} × {item.name}</span><OptionSummary item={item} />{item.notes && <p className="break-words text-xs text-slate-600">{t('Note:')} {item.notes}</p>}</li>)}</ul>
    <form onSubmit={event => { event.preventDefault(); void onSave(order, Number(minutes)) }} className="space-y-2 border-t border-orange-200 pt-3">
      <div className="flex flex-wrap gap-2" aria-label={t('Pickup time shortcuts')} role="group">
        {[15, 20, 30, 45, 60].map(value => <button type="button" key={value} disabled={blocked} aria-pressed={Number(minutes) === value} onClick={() => setMinutes(String(value))} className={`min-h-10 rounded-lg border px-2.5 text-xs font-semibold disabled:opacity-50 ${Number(minutes) === value ? 'border-orange-300 bg-orange-100 text-orange-800' : 'border-slate-200 bg-white text-slate-700'}`}>{t('{{count}} min', { count: value })}</button>)}
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1 text-xs font-semibold text-slate-700">{t('Minutes from now')}<input value={minutes} onChange={event => setMinutes(event.target.value)} className="min-h-11 w-24 rounded-lg border bg-white px-2 text-sm" type="number" min="5" max="240" step="1" required disabled={blocked} /></label>
        <Button type="submit" variant={awaiting ? 'primary' : 'outline'} className="min-h-11" disabled={blocked} isLoading={busy}>{t(awaiting ? 'Accept order' : 'Update pickup time')}</Button>
      </div>
    </form>
    {reply && <CopyWhatsAppReply key={reply} message={reply} />}
  </article>
}

export default function TakeawayAcceptanceQueue({ enabled, onChange, whatsappEnabled }) {
  const { t, locale } = useCustomerLanguage()
  const [orders, setOrders] = useState([])
  const [loadError, setLoadError] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [saved, setSaved] = useState(null)
  const [busyId, setBusyId] = useState(null)
  const watcher = useRef(null)
  const sending = useRef(false)

  useEffect(() => {
    const poll = watchPoll(async (signal) => (await authenticatedApiRequest(endpoint, { signal })).orders,
      next => { setOrders(next); setLoadError(false) }, () => setLoadError(true), { interval: 5000 })
    watcher.current = poll
    return () => { watcher.current = null; poll.stop() }
  }, [])

  async function save(order, minutes) {
    const poll = watcher.current
    if (!poll || sending.current || loadError) return
    sending.current = true
    setBusyId(order.id)
    setSaveError('')
    setSaved(null)
    poll.invalidate()
    try {
      const { order: updated } = await authenticatedApiRequest(`${endpoint}/${encodeURIComponent(order.id)}`, { method: 'PATCH', body: { minutes, expectedVersion: order.version } })
      if (watcher.current !== poll) return
      setOrders(current => current.map(entry => entry.id === updated.id ? { ...entry, ...updated } : entry))
      setSaved({ ...order, ...updated })
      void Promise.resolve(onChange?.()).catch(() => {})
    } catch (error) {
      if (watcher.current === poll) setSaveError(error.status === 409 ? 'This order changed. Check the current pickup time and try again.' : 'Could not save the pickup time. Check the order before retrying.')
    } finally {
      await poll.refreshLatest()
      sending.current = false
      if (watcher.current === poll) setBusyId(null)
    }
  }

  if (!enabled && !orders.length && !loadError) return null
  const waiting = orders.filter(order => order.awaitingTakeawayAcceptance)
  const accepted = orders.filter(order => !order.awaitingTakeawayAcceptance)
  const renderCard = order => <TakeawayAcceptanceCard key={order.id} order={order} blocked={Boolean(busyId || loadError)} busy={busyId === order.id} onSave={save} whatsappEnabled={whatsappEnabled} />
  const confirmed = saved && orders.find(order => order.id === saved.id && !order.awaitingTakeawayAcceptance)
  const recentReply = whatsappEnabled && confirmed ? takeawayConfirmationText(confirmed) : ''
  return <section className="space-y-3 rounded-2xl border border-orange-200 bg-white p-4 sm:p-5" aria-label={t('Online take-away orders')}>
    <header className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-bold text-slate-900">{t('Online take-away orders')}</h2><p className="rounded-full bg-orange-100 px-2.5 py-1 text-xs font-bold text-orange-800">{t('{{count}} awaiting confirmation', { count: waiting.length })}</p></header>
    {loadError ? <p role="alert" className="text-sm text-red-700">{t('Could not load online take-away orders.')} <button type="button" className="font-bold underline" onClick={() => void watcher.current?.refreshLatest()}>{t('Retry')}</button></p> : waiting.length === 0 && <p className="text-sm text-slate-500">{t('No new online take-away orders.')}</p>}
    {saveError && <p role="alert" className="text-sm text-red-700">{t(saveError)}</p>}
    {confirmed && <div className="space-y-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800"><p role="status">{confirmed.pickupCode} · {t('Estimated pickup: {{time}}', { time: formatPickupTime(confirmed.pickupEstimatedAt, locale) })}</p>{recentReply && <CopyWhatsAppReply key={recentReply} message={recentReply} />}</div>}
    {waiting.length > 0 && <div className="grid gap-3 lg:grid-cols-2">{waiting.map(renderCard)}</div>}
    {accepted.length > 0 && <details><summary className="cursor-pointer py-2 text-sm font-semibold text-slate-700">{t('Accepted orders')} ({accepted.length})</summary><div className="grid gap-3 pt-1 lg:grid-cols-2">{accepted.map(renderCard)}</div></details>}
  </section>
}
