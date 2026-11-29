import { useEffect, useRef, useState } from 'react'
import { useT } from './i18n'
import { hasVoice, pauseSpeech, resumeSpeech, speak, speechOutputSupported, stopSpeech, useRecognition } from './lib/speech'
import type { Lang } from './lib/text'
import { wordCount } from './lib/text'
import { useWisprInput } from './lib/wispr'

/** Every spoken answer is also shown on screen, with Play, Pause and Slow. */
export function Speakable({ text, lang, autoplay = false, prominent = false, children }: { text: string; lang: Lang; autoplay?: boolean; prominent?: boolean; children?: React.ReactNode }) {
  const { t } = useT()
  const [state, setState] = useState<'idle' | 'playing' | 'paused'>('idle')
  const [rate, setRate] = useState(1)
  const canSpeak = speechOutputSupported() && hasVoice(lang)
  useEffect(() => {
    if (autoplay && text && canSpeak) {
      setState('playing')
      speak(text, lang, 1, () => setState('idle'))
    }
    return () => stopSpeech()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text])
  const play = (rate: number) => {
    setState('playing')
    speak(text, lang, rate, () => setState('idle'))
  }
  return (
    <div className={'speakable' + (prominent ? ' prominent' : '') + (!hasVoice(lang) ? ' readable-fallback' : '')}>
      <div className="speak-text">{children ?? text}</div>
      {canSpeak ? (
        <div className="row">
          {state === 'playing' ? (
            <button className="btn small" onClick={() => { pauseSpeech(); setState('paused') }}>⏸ {t('pause')}</button>
          ) : state === 'paused' ? (
            <button className="btn small" onClick={() => { resumeSpeech(); setState('playing') }}>▶ {t('play')}</button>
          ) : (
            <button className="btn small" onClick={() => play(rate)}>▶ {prominent ? t('listen') : t('play')}</button>
          )}
          {!prominent && <button className="btn small ghost" onClick={() => play(0.7)}>🐢 {t('slow')}</button>}
          {prominent && <label className="speak-speed">{t('speechSpeed')} <select aria-label={t('speechSpeed')} value={rate} onChange={(e) => setRate(Number(e.target.value))}><option value={0.8}>0.8×</option><option value={1}>1×</option><option value={1.2}>1.2×</option></select></label>}
        </div>
      ) : (
        <p className="voice-fallback" role="status">{t('readAloudFallback')}</p>
      )}
    </div>
  )
}

export function UrgentBanner() {
  const { t } = useT()
  return (
    <div className="urgent" role="alert">
      ⚠️ {t('urgentBanner')} <a href="tel:15100">📞 15100</a>
    </div>
  )
}

export function Disclaimer() {
  const { t } = useT()
  return <p className="disclaimer">{t('disclaimer')}</p>
}

/**
 * Voice-first input with a manual alternative. Calls onDone(text) when the user finishes.
 * Fewer than 3 words counts as "not heard clearly"; after 2 such tries the typing box opens.
 */
/** Whether the phone has a connection right now (speech recognition needs one; the rest of the app does not). */
function useOnline(): boolean {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine))
  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])
  return online
}

export function MicPanel({ lang, prompt, onDone, big = false, minWords = 3 }: { lang: Lang; prompt: string; onDone: (text: string) => void; big?: boolean; minWords?: number }) {
  const { t } = useT()
  const rec = useRecognition(lang)
  const wispr = useWisprInput(lang)
  const [fails, setFails] = useState(0)
  const [typing, setTyping] = useState(false)
  const [notClear, setNotClear] = useState(false)
  const [draft, setDraft] = useState('')
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const shown = (rec.text + ' ' + rec.interim).trim()
  const online = useOnline()
  const noNet = !online
  const transcript = rec.listening ? shown : draft
  const typeOnly = typing || noNet || rec.error === 'unsupported' || rec.error === 'denied'
  const capturing = rec.listening || wispr.status === 'recording' || wispr.status === 'sending'

  useEffect(() => {
    if (rec.text && !rec.listening) setDraft(rec.text)
  }, [rec.text, rec.listening])
  const setRecognizedText = rec.setText
  useEffect(() => {
    if (wispr.text) {
      setDraft(wispr.text)
      setRecognizedText(wispr.text)
    }
  }, [wispr.text, setRecognizedText])
  useEffect(() => {
    if (typeOnly || wispr.error) inputRef.current?.focus()
  }, [typeOnly, wispr.error])

  const startBrowser = () => {
    rec.setText(draft)
    rec.start(Boolean(draft.trim()))
  }
  const startPrimary = () => {
    setNotClear(false)
    if (wispr.available && online) void wispr.start()
    else startBrowser()
  }
  const stopBrowser = async () => {
    const result = await rec.stop()
    const captured = result.complete ? result.text : result.review
    setDraft(captured)
    rec.setText(captured)
  }
  const done = () => {
    const text = draft.trim()
    if (wordCount(text) < minWords) {
      setNotClear(true)
      const count = fails + 1
      setFails(count)
      if (count >= 2) setTyping(true)
      speak(t('notClear'), lang)
      return
    }
    setNotClear(false)
    onDone(text)
  }
  const updateDraft = (value: string) => {
    setDraft(value)
    rec.setText(value)
    wispr.setText(value)
  }

  return (
    <div className="mic-panel">
      <p className="prompt">{prompt}</p>
      {wispr.available && <p className="muted small" role="note">{t('wisprNotice')}</p>}
      {rec.error === 'denied' && <p className="warn">{t('micDenied')}</p>}
      {rec.error === 'unsupported' && <p className="warn">{t('micUnsupported')}</p>}
      {(noNet || rec.error === 'network') && <p className="warn">{t('offline')}</p>}
      {wispr.error && <p className="warn" role="status">{t('wisprError')}: {wispr.error}</p>}
      {wispr.limitReached && <p className="hint" role="status">{t('wisprLimit')}</p>}
      {wispr.status === 'recording' && <p className="listening" role="status">{t('wisprRecording')}</p>}
      {wispr.status === 'sending' && <p className="hint" role="status">{t('wisprSending')}</p>}
      {wispr.status === 'transcribed' && <p className="hint" role="status">{t('wisprTranscript')}</p>}
      {!rec.listening && !rec.stopping && wispr.status !== 'sending' && (
        <button className={'mic ' + (big ? 'big ' : '')} onClick={() => wispr.status === 'recording' ? wispr.stop() : startPrimary()} aria-label={wispr.status === 'recording' ? t('stop') : t('tapToSpeak')}>
          {wispr.status === 'recording' ? '■' : '🎤'}<span>{wispr.status === 'recording' ? t('stop') : t('tapToSpeak')}</span>
        </button>
      )}
      {rec.listening && <button className={'mic ' + (big ? 'big ' : '') + 'on'} disabled={rec.stopping} onClick={() => void stopBrowser()} aria-label={t('stop')}>■<span>{t('stop')}</span></button>}
      {rec.listening && <div className="listening"><div className="wave" aria-hidden><i /><i /><i /><i /><i /><i /><i /></div><p>{t('listening')}</p></div>}
      {rec.listening && rec.silence === 1 && <p className="hint">{t('keepTalking')}</p>}
      {rec.listening && rec.silence === 2 && <button className="btn" onClick={() => { void rec.stop().then((result) => { setDraft(result.review || result.text); startBrowser() }) }}>↻ {t('retry')}</button>}
      {notClear && <p className="warn">{t('notClear')}</p>}
      {rec.needsReview && !rec.listening && <p className="hint">{t('checkHeard')}</p>}
      <label className="field">
        <span>{t('transcript')}</span>
        <textarea ref={inputRef} value={transcript} onChange={(event) => updateDraft(event.target.value)} rows={big ? 5 : 3} readOnly={rec.listening} autoFocus={typeOnly || Boolean(wispr.error)} />
      </label>
      {wispr.error && !rec.listening && !typeOnly && <button className="btn ghost" onClick={startBrowser}>🎤 {t('browserFallback')}</button>}
      {!capturing && (draft.trim() || typeOnly || wispr.status === 'transcribed') && <button className="btn primary" onClick={done}>✓ {t('done')}</button>}
      {!typeOnly && !rec.listening && <button className="btn ghost" onClick={() => { setTyping(true); inputRef.current?.focus() }}>⌨ {t('typeInstead')}</button>}
    </div>
  )
}
