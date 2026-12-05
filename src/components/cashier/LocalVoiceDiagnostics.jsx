import { useEffect, useRef } from 'react'
import useCustomerLanguage from '../../hooks/useCustomerLanguage'

export default function LocalVoiceDiagnostics({ capture }) {
  const { t } = useCustomerLanguage()
  const player = useRef(null)
  const wavDownload = useRef(null)
  const { wav, ...log } = capture

  useEffect(() => {
    const url = URL.createObjectURL(new Blob([wav], { type: 'audio/wav' }))
    const audio = player.current
    audio.src = url
    wavDownload.current.href = url
    return () => { audio.removeAttribute('src'); URL.revokeObjectURL(url) }
  }, [wav])

  const json = JSON.stringify(log, null, 2)
  return <section className="space-y-2 rounded-lg border p-3 text-xs" aria-label={t('Local recording diagnostics')}>
    <audio ref={player} controls preload="metadata" className="max-w-full" aria-label={t('Replay the exact recording')} />
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      <div><dt>{t('WAV duration')}</dt><dd>{(log.wavDurationMs / 1000).toFixed(2)} s</dd></div>
      <div><dt>{t('Capture timing gap')}</dt><dd>{log.wallMinusWavMs} ms</dd></div>
      <div><dt>{t('Stop reason')}</dt><dd>{t(log.stopReason === 'limit' ? '15-second limit' : 'Manual stop')}</dd></div>
      <div><dt>{t('RMS · first / second half')}</dt><dd>{log.firstHalfRms.toFixed(3)} / {log.lastHalfRms.toFixed(3)}</dd></div>
    </dl>
    {log.httpStatus != null && log.httpStatus < 400 && <p className="whitespace-pre-wrap break-words"><strong>{t('Raw ASR transcript')}:</strong> {log.diagnostic?.asr?.rawText || '—'}</p>}
    <div className="flex flex-wrap gap-x-4 gap-y-2">
      <a ref={wavDownload} className="font-semibold underline" download="dineos-voice-recording.wav">{t('Save WAV locally')}</a>
      <a className="font-semibold underline" download="dineos-voice-diagnostic.json" href={`data:application/json;charset=utf-8,${encodeURIComponent(json)}`}>{t('Save diagnostic log')}</a>
    </div>
    <details><summary className="cursor-pointer font-semibold">{t('Timing, VAD and ASR details')}</summary><pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-words">{json}</pre></details>
  </section>
}
