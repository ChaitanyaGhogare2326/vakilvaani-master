import { useEffect, useState } from 'react'
import { useT } from './i18n'
import { hasVoice, pauseSpeech, resumeSpeech, speak, speechOutputSupported, stopSpeech, useRecognition } from './lib/speech'
import type { Lang } from './lib/text'
import { wordCount } from './lib/text'

/** Every spoken answer is also shown on screen, with Play, Pause and Slow. */
export function Speakable({ text, lang, autoplay = false, children }: { text: string; lang: Lang; autoplay?: boolean; children?: React.ReactNode }) {
  const { t } = useT()
  const [state, setState] = useState<'idle' | 'playing' | 'paused'>('idle')
  const canSpeak = speechOutputSupported()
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
    <div className="speakable">
      <div className="speak-text">{children ?? text}</div>
      {canSpeak ? (
        <div className="row">
          {state === 'playing' ? (
            <button className="btn small" onClick={() => { pauseSpeech(); setState('paused') }}>⏸ {t('pause')}</button>
          ) : state === 'paused' ? (
            <button className="btn small" onClick={() => { resumeSpeech(); setState('playing') }}>▶ {t('play')}</button>
          ) : (
            <button className="btn small" onClick={() => play(1)}>▶ {t('play')}</button>
          )}
          <button className="btn small ghost" onClick={() => play(0.7)}>🐢 {t('slow')}</button>
          {!hasVoice(lang) && <span className="muted small">{t('noVoice')}</span>}
        </div>
      ) : (
        <p className="muted small">{t('noVoice')}</p>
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
  const [fails, setFails] = useState(0)
  const [typing, setTyping] = useState(false)
  const [notClear, setNotClear] = useState(false)
  const shown = (rec.text + ' ' + rec.interim).trim()
  const online = useOnline()
  const noNet = !online // a speech-service network error shows the warning below but keeps the mic (review 5)
  const typingNow = typing || noNet // with no internet the typing box opens straight away

  const finish = async () => {
    const r = await rec.stop() // waits for the last words to arrive
    // some words were only half-heard: the hook already shows them; the person checks them and taps Done
    if (!r.complete) return
    const text = r.text.trim()
    if (wordCount(text) < minWords) {
      setNotClear(true)
      const f = fails + 1
      setFails(f)
      if (f >= 2) setTyping(true)
      speak(t('notClear'), lang)
      return
    }
    setNotClear(false)
    onDone(text)
  }

  return (
    <div className="mic-panel">
      <p className="prompt">{prompt}</p>
      {rec.error === 'denied' && <p className="warn">{t('micDenied')}</p>}
      {rec.error === 'unsupported' && <p className="warn">{t('micUnsupported')}</p>}
      {(noNet || rec.error === 'network') && <p className="warn">{t('offline')}</p>}
      {(!typingNow || rec.listening) && rec.error !== 'unsupported' && rec.error !== 'denied' && (
        <button
          className={'mic ' + (big ? 'big ' : '') + (rec.listening ? 'on' : '')}
          disabled={rec.stopping}
          onClick={() => (rec.listening ? void finish() : (setNotClear(false), rec.start()))}
          aria-label={rec.listening ? t('stop') : t('tapToSpeak')}
        >
          {rec.listening ? '■' : '🎤'}
          <span>{rec.listening ? t('stop') : t('tapToSpeak')}</span>
        </button>
      )}
      {rec.listening && (
        <div className="listening">
          <div className="wave" aria-hidden><i /><i /><i /><i /><i /><i /><i /></div>
          <p>{t('listening')}</p>
        </div>
      )}
      {rec.listening && rec.silence === 1 && <p className="hint">{t('keepTalking')}</p>}
      {rec.listening && rec.silence === 2 && (
        <button className="btn" onClick={async () => { await rec.stop(); rec.start() }}>↻ {t('retry')}</button>
      )}
      {notClear && <p className="warn">{t('notClear')}</p>}
      {rec.needsReview && !rec.listening && <p className="hint">{t('checkHeard')}</p>}
      {(shown || typingNow || rec.error) && (
        <label className="field">
          <span>{t('transcript')}</span>
          <textarea
            value={rec.listening ? shown : rec.text}
            onChange={(e) => rec.setText(e.target.value)}
            rows={big ? 5 : 2}
            readOnly={rec.listening}
          />
        </label>
      )}
      <div className="row">
        {!rec.listening && (rec.text.trim() || typingNow) && (
          <button className="btn primary" onClick={() => { const v = rec.text.trim(); if (v) onDone(v) }}>✓ {t('done')}</button>
        )}
        {!typingNow && !rec.listening && (
          <button className="btn ghost" onClick={() => setTyping(true)}>⌨ {t('typeInstead')}</button>
        )}
      </div>
    </div>
  )
}
