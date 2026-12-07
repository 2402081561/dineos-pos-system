import { useId, useState } from 'react'
import useCustomerLanguage from '../../hooks/useCustomerLanguage'
import useShopSettings from '../../hooks/useShopSettings'
import Button from '../common/Button'

export default function TakeawayQrCard() {
  const { t } = useCustomerLanguage()
  const { config } = useShopSettings()
  const id = useId()
  const [image, setImage] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const url = new URL('/takeaway', window.location.origin).href

  async function generate() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const QRCode = await import('qrcode')
      setImage(await QRCode.toDataURL(url, { width: 320, margin: 2, errorCorrectionLevel: 'M' }))
    } catch {
      setError('QR code could not be generated. Please retry.')
    } finally {
      setBusy(false)
    }
  }

  return <section aria-labelledby={`${id}-title`} className="overflow-hidden rounded-2xl border border-orange-200 bg-orange-50/60">
    <div className="grid gap-4 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:p-5">
      <div className="flex items-center gap-3 sm:gap-4">
        <span aria-hidden="true" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-orange-200 bg-white text-orange-700 sm:h-12 sm:w-12">
          <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 3h6v6H3zm12 0h6v6h-6zM3 15h6v6H3zm12 6h-2v-5h4m4-3v4h-4v4h4m-9-9H9m-6 0h2m7-8v4m0 5v-2m4 2h1" />
          </svg>
        </span>
        <div className="min-w-0">
          <h2 id={`${id}-title`} className="text-base font-bold text-slate-900 sm:text-lg">{t('Take-away QR code')}</h2>
          <p className="mt-0.5 text-sm text-slate-600">{t('For pickup orders without a table.')}</p>
        </div>
      </div>
      <Button variant={image ? 'outline' : 'primary'} className="min-h-11 w-full sm:w-auto" aria-expanded={Boolean(image)} aria-controls={`${id}-preview`} isLoading={busy} onClick={() => image ? setImage('') : generate()}>{t(image ? 'Hide QR code' : 'Show take-away QR')}</Button>
      {!config.takeawayQrEnabled && <p className="rounded-lg bg-white px-3 py-2 text-sm font-medium text-amber-800 sm:col-span-2">{t('Enable take-away QR in Shop settings before customers use this code.')}</p>}
      {error && <p role="alert" className="text-sm text-red-700 sm:col-span-2">{t(error)}</p>}
    </div>
    <div id={`${id}-preview`} hidden={!image}>
      {image && <div className="grid items-center gap-4 border-t border-orange-200 bg-white p-4 sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-6 sm:p-5">
        <img className="mx-auto block w-56 max-w-full rounded-lg border border-slate-200" width="320" height="320" src={image} alt={t('Take-away QR code')} />
        <div className="min-w-0 space-y-3 text-center sm:text-left">
          <p className="break-all text-sm text-slate-600">{url}</p>
          <div className="flex flex-wrap justify-center gap-2 sm:justify-start">
            <a className="inline-flex min-h-11 items-center rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-orange-700" href={image} download="dineos-takeaway-qr.png">{t('Download take-away QR')}</a>
            <a className="inline-flex min-h-11 items-center rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50" href={url} target="_blank" rel="noreferrer">{t('Open take-away page')}</a>
          </div>
          {/^(localhost|127\.0\.0\.1)$/.test(window.location.hostname) && <p className="text-xs leading-5 text-amber-800">{t('Local preview only. This QR will not open on another phone until a reachable website is configured.')}</p>}
        </div>
      </div>}
    </div>
  </section>
}
