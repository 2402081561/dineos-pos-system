import { voiceMenuVocabulary } from './voiceMenuMatch.js'

export const VOICE_RECORDING_LIMIT_MS = 15000
export const CANTONESE_VOICE_LANGUAGE = 'yue-Hant-HK'

export function browserVoiceProvider(host = globalThis.window) {
  const Recognition = host?.SpeechRecognition ?? host?.webkitSpeechRecognition
  const Phrase = host?.SpeechRecognitionPhrase
  return {
    name: 'Browser speech recognition',
    available: Boolean(Recognition),
    create({ language, menu, useHints = false }) {
      if (!Recognition) throw new Error('Voice input is unavailable in this browser. You can type or use keyboard dictation.')
      const recognition = new Recognition()
      recognition.lang = language
      recognition.continuous = false
      recognition.interimResults = false
      recognition.maxAlternatives = 3
      let hintsActive = false
      if (useHints && Phrase && 'phrases' in recognition) {
        try {
          const vocabulary = voiceMenuVocabulary(menu)
          recognition.phrases = vocabulary.map(name => new Phrase(name, 2))
          hintsActive = vocabulary.length > 0
        } catch { /* Some browsers expose the property but reject this mode. */ }
      }
      return { recognition, hintsActive }
    },
  }
}

export function voiceTranscripts(event) {
  const result = event.results?.[event.resultIndex ?? 0]
  return Array.from(result ?? [], entry => String(entry?.transcript ?? '').trim()).filter(Boolean).slice(0, 3)
}
