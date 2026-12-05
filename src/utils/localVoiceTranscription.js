import { buildVoiceMenu, matchVoiceDish, voiceMenuVocabulary } from './voiceMenuMatch.js'
import { LOCAL_VOICE_DEFAULT, LOCAL_VOICE_LARGE } from './localVoiceModels.js'

const ENDPOINT = '/_dineos/local-voice'
export const LOCAL_MIXED_LANGUAGE = 'mix-local'
const RATE = 16000
const MAX_SECONDS = 15

export async function localVoiceModels(signal, host = globalThis.window) {
  if (!host?.isSecureContext || !host?.AudioContext || !host?.AudioWorkletNode || !host?.navigator?.mediaDevices?.getUserMedia) return []
  try {
    const response = await host.fetch(ENDPOINT, { signal, cache: 'no-store', credentials: 'omit' })
    if (!response.ok) return []
    const { available, models } = await response.json()
    if (Array.isArray(models)) return [LOCAL_VOICE_DEFAULT, LOCAL_VOICE_LARGE].filter(model => models.includes(model))
    return available === true ? [LOCAL_VOICE_DEFAULT] : []
  } catch { return [] }
}

export async function localVoiceAvailable(signal, host = globalThis.window) {
  return (await localVoiceModels(signal, host)).includes(LOCAL_VOICE_DEFAULT)
}

export function voiceWav(chunks, sourceRate, { rejectSilence = true } = {}) {
  if (!Number.isFinite(sourceRate) || sourceRate < RATE) throw new Error('invalid-sample-rate')
  const length = Math.min(chunks.reduce((acc, channel) => acc + channel.length, 0), Math.floor(MAX_SECONDS * sourceRate))
  if (length < sourceRate * 0.22) return null
  const pcm = new Float32Array(length)
  let offset = 0
  for (const part of chunks) {
    const count = Math.min(length - offset, part.length)
    if (count <= 0) break
    pcm.set(part.subarray(0, count), offset)
    offset += count
  }
  const step = sourceRate / RATE
  const samples = Math.min(RATE * MAX_SECONDS, Math.floor(pcm.length / step))
  const buffer = new ArrayBuffer(44 + samples * 2)
  const wav = new DataView(buffer)
  const str = (pos, value) => [...value].forEach((c, i) => wav.setUint8(pos + i, c.charCodeAt(0)))
  str(0, 'RIFF'); wav.setUint32(4, buffer.byteLength - 8, true); str(8, 'WAVE'); str(12, 'fmt ')
  wav.setUint32(16, 16, true); wav.setUint16(20, 1, true); wav.setUint16(22, 1, true)
  wav.setUint32(24, RATE, true); wav.setUint32(28, RATE * 2, true); wav.setUint16(32, 2, true); wav.setUint16(34, 16, true)
  str(36, 'data'); wav.setUint32(40, samples * 2, true)
  let peak = 0
  for (let i = 0; i < samples; i++) {
    let sum = 0
    const start = Math.floor(i * step)
    const end = Math.floor((i + 1) * step)
    for (let j = start; j < end; j++) sum += pcm[j]
    const value = Math.max(-1, Math.min(1, sum / (end - start)))
    peak = Math.max(peak, Math.abs(value))
    wav.setInt16(44 + i * 2, Math.round(value * 32767), true)
  }
  return !rejectSilence || peak >= 0.003 ? buffer : null
}

// Adapt the same cashier recording lifecycle without switching browser languages.
export function localMenuHints(menu) {
  const index = buildVoiceMenu(menu.filter(item => item.isAvailable))
  const synonyms = ['Kolo Mee', '炒哥罗面', '瓦丹河', '滑蛋粿条'].filter(term => matchVoiceDish(term, index).entries.length === 1)
  const names = [...new Set([...synonyms, ...voiceMenuVocabulary(menu)])].slice(0, 30)
  return encodeURIComponent(Array.from(names.join('\n').replace(/[\uD800-\uDFFF]/gu, '')).slice(0, 280).join(''))
}

export function compactLocalMenuHints(menu) {
  const names = menu.filter(item => item.isAvailable && item.name?.trim())
  const entry = value => [...value.normalize('NFKC').replace(/[^\p{L}\p{M}\p{N} ().'-]+/gu, ' ').trim()].slice(0, 50).join('')
  const terms = names.map(item => {
    const name = entry(item.name)
    const alias = !/\p{Script=Han}/u.test(name) && Array.isArray(item.voiceAliases)
      ? item.voiceAliases.filter(value => typeof value === 'string').flatMap(value => value.split(/[|｜]/u)).map(entry).find(value => /\p{Script=Han}/u.test(value) && name.length + value.length < 50)
      : null
    return alias ? `${name} ${alias}` : name
  })
  let size = 0
  const compact = []
  for (const term of new Set(terms.filter(Boolean))) {
    if (size + term.length + Number(compact.length > 0) > 210) continue
    size += term.length + Number(compact.length > 0)
    compact.push(term)
  }
  return encodeURIComponent(compact.join('\n'))
}

export function localVoiceWavStats(wav) {
  const view = new DataView(wav)
  const wavSamples = (view.byteLength - 44) / 2
  const midpoint = Math.floor(wavSamples / 2)
  const rms = (sum, count) => count ? Math.sqrt(sum / count) : 0
  let peak = 0, first = 0, last = 0
  for (let i = 0; i < wavSamples; i++) {
    const value = view.getInt16(44 + 2 * i, true) / 32768
    peak = Math.max(peak, Math.abs(value))
    if (i < midpoint) first += value * value
    else last += value * value
  }
  return { wavSamples, wavDurationMs: wavSamples / 16, peak, rms: rms(first + last, wavSamples),
    firstHalfRms: rms(first, midpoint), lastHalfRms: rms(last, wavSamples - midpoint) }
}

export function createLocalVoiceRecognition(host = globalThis.window, menu = [], onWav, { model = LOCAL_VOICE_DEFAULT, onDiagnostic } = {}) {
  const request = new AbortController()
  let state = 'idle'
  let audio, stream, source, tap, silent
  let chunks = [], samples = 0
  let startedAt, listeningAt, stoppedAt, lastBlockAt, lastBlockSamples, stopReason
  function release() {
    if (tap) tap.port.onmessage = null
    for (const node of [source, tap, silent]) node?.disconnect()
    for (const track of stream?.getTracks() ?? []) track.stop()
    if (audio && audio.state !== 'closed') void audio.close().catch(() => {})
    source = tap = silent = stream = null
  }
  function end(error) {
    if (state === 'ended') return
    state = 'ended'
    release()
    chunks = []
    request.abort()
    if (error) recognition.onerror?.({ error })
    recognition.onend?.()
  }
  async function open() {
    let moduleUrl
    try {
      audio = new host.AudioContext()
      await audio.resume()
      if (state !== 'opening') return
      const input = await host.navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true }, video: false })
      if (state !== 'opening') { input.getTracks().forEach(track => track.stop()); return }
      stream = input
      const processor = `class VoiceTap extends AudioWorkletProcessor {
        process(inputs) { const mono = inputs[0]?.[0]; if (mono?.length) this.port.postMessage(mono); return true }
      } registerProcessor('dineos-voice-tap', VoiceTap)`
      moduleUrl = host.URL.createObjectURL(new host.Blob([processor], { type: 'application/javascript' }))
      await audio.audioWorklet.addModule(moduleUrl)
      if (state !== 'opening') return
      source = audio.createMediaStreamSource(stream)
      tap = new host.AudioWorkletNode(audio, 'dineos-voice-tap', { channelCount: 1, channelCountMode: 'explicit' })
      silent = audio.createGain()
      silent.gain.value = 0
      tap.port.onmessage = ({ data }) => {
        if (state !== 'recording' || !data?.length) return
        const room = Math.floor(audio.sampleRate * MAX_SECONDS) - samples
        if (room > 0) {
          const block = data.subarray(0, room)
          chunks.push(block)
          samples += block.length
          if (onDiagnostic) { lastBlockAt = performance.now(); lastBlockSamples = block.length }
        }
        if (samples >= audio.sampleRate * MAX_SECONDS) recognition.stop('limit')
      }
      source.connect(tap)
      tap.connect(silent)
      silent.connect(audio.destination)
      state = 'recording'
      if (onDiagnostic) listeningAt = performance.now()
      recognition.onaudiostart?.()
    } catch (error) {
      end(error?.name === 'NotAllowedError' ? 'not-allowed' : 'audio-capture')
    } finally { if (moduleUrl) host.URL.revokeObjectURL(moduleUrl) }
  }
  async function finish() {
    let snapshot
    try {
      const wav = voiceWav(chunks, audio.sampleRate)
      chunks = []
      release()
      if (!wav) { end('no-speech'); return }
      if (onWav) { onWav(wav); end(); return }
      if (onDiagnostic) {
        const stats = localVoiceWavStats(wav)
        snapshot = { wav, model, stopReason, ...stats,
          startToListeningMs: Math.round(listeningAt - startedAt), captureWindowMs: Math.round(stoppedAt - listeningAt),
          wallMinusWavMs: Math.round(stoppedAt - listeningAt - stats.wavDurationMs), sourceSampleRate: audio.sampleRate,
          acceptedSourceSamples: samples, lastBlockSamples, stopAfterLastBlockMs: Math.round(stoppedAt - lastBlockAt),
        }
        onDiagnostic(snapshot)
      }
      const reply = await host.fetch(ENDPOINT, {
        method: 'POST', credentials: 'omit', signal: request.signal,
        headers: {
          'Content-Type': 'audio/wav', 'X-DineOS-Local-Voice': '1', 'X-DineOS-Voice-Model': model,
          ...(onDiagnostic ? { 'X-DineOS-Voice-Diagnostics': '1' } : {}),
          'X-DineOS-Voice-Menu': model === LOCAL_VOICE_LARGE ? compactLocalMenuHints(menu) : localMenuHints(menu),
        }, body: wav,
      })
      if (state !== 'processing') return
      if (!reply.ok) {
        if (snapshot) onDiagnostic({ ...snapshot, httpStatus: reply.status })
        end(reply.status === 409 ? 'local-busy' : reply.status === 503 ? 'local-unavailable' : 'local-failed')
        return
      }
      const { text, diagnostic } = await reply.json()
      if (state !== 'processing') return
      if (snapshot) onDiagnostic({ ...snapshot, httpStatus: reply.status, text, diagnostic })
      if (typeof text !== 'string' || !text.trim()) { end('no-speech'); return }
      recognition.onresult?.({ resultIndex: 0, results: [[{ transcript: text }]] })
      end()
    } catch {
      if (snapshot && state === 'processing') onDiagnostic({ ...snapshot, error: 'local-failed' })
      end('local-failed')
    }
  }
  const recognition = {
    start() { if (state === 'idle') { state = 'opening'; if (onDiagnostic) startedAt = performance.now(); void open() } },
    stop(reason = 'manual') {
      if (state === 'opening') { end('no-speech'); return }
      if (state !== 'recording') return
      if (onDiagnostic) { stoppedAt = performance.now(); stopReason = reason }
      state = 'processing'
      recognition.onaudioend?.()
      void finish()
    },
    abort() { end() },
  }
  return recognition
}
