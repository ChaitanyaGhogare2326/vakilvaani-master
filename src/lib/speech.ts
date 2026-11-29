// Browser speech: recognition (Web Speech API) and read-aloud (speechSynthesis). Both degrade to text when missing.
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Lang } from './text'

export const LOCALE: Record<Lang, string> = { mr: 'mr-IN', hi: 'hi-IN', en: 'en-IN' }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SR = any

function recognitionCtor(): (new () => SR) | null {
  const w = window as unknown as Record<string, unknown>
  return (w.SpeechRecognition || w.webkitSpeechRecognition || null) as (new () => SR) | null
}

export const speechInputSupported = () => typeof window !== 'undefined' && recognitionCtor() !== null

export type MicError = 'unsupported' | 'denied' | 'network' | 'other' | null

const MAX_MS = 120_000 // keep listening up to 2 minutes
const SILENCE_PROMPT_MS = 6_000
const SILENCE_RETRY_MS = 12_000
const FINALIZE_MS = 1_500 // how long stop() waits for the last result before giving up
const MAX_ERROR_RESTARTS = 3 // network or audio errors in a row before we stop retrying

/**
 * Continuous listening. Chrome on Android stops after short pauses, so recognition is restarted automatically until
 * stop() is called or 2 minutes pass.
 * Review fixes (28 Nov): every session has an id and stale callbacks from an older recognizer are ignored, so Retry
 * cannot create competing recognizers; stop() is async and resolves with the final transcript only after the
 * recognizer has ended (the last words often arrive after stop); errors restart with backoff, at most 3 times.
 */
export function useRecognition(lang: Lang) {
  const [listening, setListening] = useState(false)
  const [stopping, setStopping] = useState(false)
  const [finalText, setFinalText] = useState('')
  const [interim, setInterim] = useState('')
  const [error, setError] = useState<MicError>(null)
  const [silence, setSilence] = useState<0 | 1 | 2>(0)
  // true when a stop (manual, the 2-minute limit, or a timeout) left half-heard words: the text shown includes them
  // and must be checked by the person before it is used (review 3: the automatic stop used to drop them)
  const [needsReview, setNeedsReview] = useState(false)
  const recRef = useRef<SR>(null)
  const sessionRef = useRef(0)
  const wantRef = useRef(false)
  const startedAt = useRef(0)
  const lastHeard = useRef(0)
  const finalRef = useRef('')
  const interimRef = useRef('')
  const errorsInRow = useRef(0)
  const endWaiters = useRef<Array<() => void>>([])
  const uncertainRef = useRef('') // interim words left over when a recognizer ended: never accepted without review
  const restartTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const clearRestart = () => {
    if (restartTimer.current) clearTimeout(restartTimer.current)
    restartTimer.current = null
  }

  const flushEnd = () => {
    const w = endWaiters.current
    endWaiters.current = []
    for (const f of w) f()
  }

  /**
   * Stop listening. Resolves once the recognizer has ended (or after 1.5 s) with the confirmed transcript.
   * complete=false means some words were only half-heard (interim) or finalizing timed out: the caller must show
   * the text for review instead of accepting it (review 2, finding A). Late callbacks are then ignored.
   */
  const stop = useCallback((): Promise<{ text: string; complete: boolean; review: string }> => {
    wantRef.current = false
    clearRestart()
    const rec = recRef.current
    const result = (timedOut: boolean) => {
      const pending = (uncertainRef.current + ' ' + interimRef.current).trim()
      return { text: finalRef.current, complete: !timedOut && !pending, review: (finalRef.current + ' ' + pending).trim() }
    }
    if (!rec) {
      setListening(false)
      return Promise.resolve(result(false))
    }
    setStopping(true)
    return new Promise((resolve) => {
      let done = false
      const finish = (timedOut: boolean) => {
        if (done) return
        done = true
        const r = result(timedOut)
        sessionRef.current += 1 // anything arriving after this belongs to no session
        if (!r.complete) {
          // whoever stopped it (the person or the time limit), the unfinished words are kept for review, not dropped
          finalRef.current = r.review
          setFinalText(r.review)
          setNeedsReview(true)
        }
        try {
          if (timedOut) rec.abort?.()
        } catch {
          /* already ended */
        }
        interimRef.current = ''
        uncertainRef.current = ''
        setInterim('')
        setListening(false)
        setStopping(false)
        recRef.current = null
        resolve(r)
      }
      endWaiters.current.push(() => finish(false))
      setTimeout(() => finish(true), FINALIZE_MS)
      try {
        rec.stop()
      } catch {
        finish(true)
      }
    })
  }, [])

  // when the connection comes back, a network error no longer blocks the microphone (review 4)
  useEffect(() => {
    const back = () => setError((e) => (e === 'network' ? null : e))
    window.addEventListener('online', back)
    return () => window.removeEventListener('online', back)
  }, [])

  useEffect(() => {
    if (!listening) return
    const id = setInterval(() => {
      const quiet = Date.now() - lastHeard.current
      setSilence(quiet >= SILENCE_RETRY_MS ? 2 : quiet >= SILENCE_PROMPT_MS ? 1 : 0)
      if (Date.now() - startedAt.current > MAX_MS) void stop()
    }, 500)
    return () => clearInterval(id)
  }, [listening, stop])

  const start = useCallback(
    (keep = false) => {
      const Ctor = recognitionCtor()
      if (!Ctor) {
        setError('unsupported')
        return
      }
      // a new session: any callback from an older recognizer is now stale
      const session = ++sessionRef.current
      try {
        recRef.current?.abort?.()
      } catch {
        /* already ended */
      }
      if (!keep) {
        finalRef.current = ''
        setFinalText('')
      }
      clearRestart()
      endWaiters.current = [] // a previous stop that timed out must not suppress this recording's review (review 5)
      interimRef.current = ''
      uncertainRef.current = ''
      setInterim('')
      setError(null)
      setNeedsReview(false)
      setSilence(0)
      errorsInRow.current = 0
      wantRef.current = true
      startedAt.current = Date.now()
      lastHeard.current = Date.now()
      const live = () => session === sessionRef.current

      const begin = () => {
        if (!live() || !wantRef.current) return
        const rec = new Ctor()
        rec.lang = LOCALE[lang]
        rec.continuous = true
        rec.interimResults = true
        rec.maxAlternatives = 1
        rec.onresult = (e: SR) => {
          if (!live()) return
          lastHeard.current = Date.now()
          errorsInRow.current = 0
          let interimNow = ''
          for (let i = e.resultIndex; i < e.results.length; i++) {
            const r = e.results[i]
            if (r.isFinal) {
              finalRef.current = (finalRef.current + ' ' + r[0].transcript).trim()
              setFinalText(finalRef.current)
            } else interimNow += r[0].transcript
          }
          interimRef.current = interimNow
          setInterim(interimNow)
        }
        rec.onerror = (e: SR) => {
          if (!live()) return
          const code = String(e.error || '')
          if (code === 'not-allowed' || code === 'service-not-allowed' || code === 'language-not-supported') {
            wantRef.current = false
            setError(code === 'language-not-supported' ? 'unsupported' : 'denied')
          } else if (code === 'network' || code === 'audio-capture') {
            errorsInRow.current += 1
            setError(code === 'network' ? 'network' : 'other')
            if (errorsInRow.current >= MAX_ERROR_RESTARTS) wantRef.current = false
          } else if (code !== 'no-speech' && code !== 'aborted') setError('other')
        }
        rec.onend = () => {
          if (!live()) return
          // a half-heard phrase is kept aside for review, never silently accepted
          if (interimRef.current.trim()) {
            uncertainRef.current = (uncertainRef.current + ' ' + interimRef.current).trim()
            interimRef.current = ''
            setInterim('')
          }
          if (wantRef.current && Date.now() - startedAt.current < MAX_MS) {
            const backoff = errorsInRow.current ? 500 * 2 ** (errorsInRow.current - 1) : 0
            clearRestart()
            restartTimer.current = setTimeout(() => {
              restartTimer.current = null
              try {
                begin()
              } catch {
                setListening(false)
              }
            }, backoff)
          } else {
            // ended by itself (time limit or retries used up), not by stop(): half-heard words go to review (review 4)
            if (!endWaiters.current.length && uncertainRef.current) {
              finalRef.current = (finalRef.current + ' ' + uncertainRef.current).trim()
              uncertainRef.current = ''
              setFinalText(finalRef.current)
              setNeedsReview(true)
            }
            setListening(false)
            flushEnd()
          }
        }
        recRef.current = rec
        rec.start()
      }
      try {
        begin()
        setListening(true)
      } catch {
        setError('other')
      }
    },
    [lang],
  )

  // stop cleanly when the component goes away
  useEffect(
    () => () => {
      wantRef.current = false
      if (restartTimer.current) clearTimeout(restartTimer.current)
      sessionRef.current += 1
      try {
        recRef.current?.abort?.()
      } catch {
        /* ignore */
      }
    },
    [],
  )

  const setText = useCallback((t: string) => {
    finalRef.current = t
    setFinalText(t)
  }, [])

  return { listening, stopping, text: finalText, interim, error, silence, needsReview, start, stop, setText }
}

// ---- read aloud -------------------------------------------------------------

export const speechOutputSupported = () => typeof window !== 'undefined' && 'speechSynthesis' in window

function voiceFor(lang: Lang): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices()
  const want = LOCALE[lang].toLowerCase()
  return (
    voices.find((v) => v.lang.toLowerCase() === want) ||
    voices.find((v) => v.lang.toLowerCase().startsWith(lang)) ||
    // Marathi voices are often missing; Hindi voices read Devanagari reasonably
    (lang === 'mr' ? voices.find((v) => v.lang.toLowerCase().startsWith('hi')) : null) ||
    null
  )
}

export function hasVoice(lang: Lang): boolean {
  return speechOutputSupported() && voiceFor(lang) !== null
}

export function speak(text: string, lang: Lang, rate = 1, onEnd?: () => void) {
  if (!speechOutputSupported()) {
    onEnd?.()
    return
  }
  const synth = window.speechSynthesis
  synth.cancel()
  const u = new SpeechSynthesisUtterance(text)
  u.lang = LOCALE[lang]
  const v = voiceFor(lang)
  if (v) u.voice = v
  u.rate = rate
  u.onend = () => onEnd?.()
  u.onerror = () => onEnd?.()
  synth.speak(u)
}

export function pauseSpeech() {
  if (speechOutputSupported()) window.speechSynthesis.pause()
}
export function resumeSpeech() {
  if (speechOutputSupported()) window.speechSynthesis.resume()
}
export function stopSpeech() {
  if (speechOutputSupported()) window.speechSynthesis.cancel()
}
