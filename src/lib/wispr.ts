import { useCallback, useEffect, useRef, useState } from 'react'
import type { Lang } from './text'

export type WisprStatus = 'idle' | 'recording' | 'sending' | 'transcribed'
const MAX_RECORDING_MS = 60_000
const MAX_WAV_BYTES = 2_900_000

/** Convert channel samples to mono 16 kHz 16-bit PCM WAV. */
export function encodeMonoWav16k(channels: Float32Array[], inputRate: number): ArrayBuffer {
  const sourceLength = Math.max(0, ...channels.map((channel) => channel.length))
  const mono = new Float32Array(sourceLength)
  for (const channel of channels) for (let i = 0; i < channel.length; i++) mono[i] += channel[i] / channels.length
  const ratio = inputRate / 16000
  const outputLength = Math.max(1, Math.floor(sourceLength / ratio))
  const buffer = new ArrayBuffer(44 + outputLength * 2)
  const view = new DataView(buffer)
  const writeText = (offset: number, value: string) => { for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i)) }
  writeText(0, 'RIFF'); view.setUint32(4, 36 + outputLength * 2, true); writeText(8, 'WAVE'); writeText(12, 'fmt ')
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true)
  view.setUint32(24, 16000, true); view.setUint32(28, 32000, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true)
  writeText(36, 'data'); view.setUint32(40, outputLength * 2, true)
  for (let i = 0; i < outputLength; i++) {
    const position = i * ratio
    const left = Math.floor(position)
    const fraction = position - left
    const sample = (mono[left] ?? 0) * (1 - fraction) + (mono[Math.min(left + 1, sourceLength - 1)] ?? 0) * fraction
    const clamped = Math.max(-1, Math.min(1, sample))
    view.setInt16(44 + i * 2, clamped < 0 ? clamped * 32768 : clamped * 32767, true)
  }
  return buffer
}

export function useWisprInput(lang: Lang) {
  const [available, setAvailable] = useState(false)
  const [status, setStatus] = useState<WisprStatus>('idle')
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [limitReached, setLimitReached] = useState(false)
  const recorder = useRef<MediaRecorder | null>(null)
  const stream = useRef<MediaStream | null>(null)
  const chunks = useRef<Blob[]>([])
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const activeRef = useRef(true)

  useEffect(() => {
    activeRef.current = true
    fetch('/api/wispr').then(async (response) => {
      const result: unknown = await response.json()
      if (activeRef.current && result && typeof result === 'object' && 'available' in result) setAvailable((result as { available: unknown }).available === true)
    }).catch(() => { if (activeRef.current) setAvailable(false) })
    return () => {
      activeRef.current = false
      if (timer.current) clearTimeout(timer.current)
      if (recorder.current?.state === 'recording') recorder.current.stop()
      stream.current?.getTracks().forEach((track) => track.stop())
      stream.current = null
    }
  }, [])

  const cleanup = useCallback(() => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    stream.current?.getTracks().forEach((track) => track.stop())
    stream.current = null
  }, [])

  const transcribe = useCallback(async (parts: Blob[]) => {
    cleanup()
    if (!parts.length) { setStatus('idle'); setError('No audio was captured.'); return }
    setStatus('sending')
    try {
      const blob = new Blob(parts, { type: parts[0]?.type || 'audio/webm' })
      const AudioContextConstructor = window.AudioContext
      const context = new AudioContextConstructor()
      const decoded = await context.decodeAudioData(await blob.arrayBuffer())
      const channels = Array.from({ length: decoded.numberOfChannels }, (_, index) => decoded.getChannelData(index))
      const wav = encodeMonoWav16k(channels, decoded.sampleRate)
      await context.close()
      if (wav.byteLength > MAX_WAV_BYTES) throw new Error('Recording is too large. Please try a shorter clip.')
      let binary = ''
      const bytes = new Uint8Array(wav)
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
      const response = await fetch('/api/wispr', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ audio: btoa(binary), language: [lang] }),
      })
      const result: unknown = await response.json()
      const transcript = result && typeof result === 'object' && 'text' in result ? (result as { text?: unknown }).text : undefined
      if (!response.ok || typeof transcript !== 'string') throw new Error(result && typeof result === 'object' && 'error' in result ? String((result as { error: unknown }).error) : 'Transcription failed.')
      setText(transcript); setStatus('transcribed'); setError('')
    } catch (cause) {
      setStatus('idle')
      setError(cause instanceof Error ? cause.message : 'Wispr transcription failed.')
    }
  }, [cleanup, lang])

  const start = useCallback(async () => {
    setError(''); setText(''); setLimitReached(false); chunks.current = []
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error('This browser cannot record audio.')
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } })
      const mimeType = ['audio/webm;codecs=opus', 'audio/mp4'].find((type) => MediaRecorder.isTypeSupported(type))
      const activeRecorder = new MediaRecorder(stream.current, mimeType ? { mimeType } : undefined)
      recorder.current = activeRecorder
      activeRecorder.ondataavailable = (event) => { if (event.data.size) chunks.current.push(event.data) }
      activeRecorder.onstop = () => { void transcribe(chunks.current) }
      activeRecorder.start()
      setStatus('recording')
      timer.current = setTimeout(() => {
        setLimitReached(true)
        if (activeRecorder.state === 'recording') activeRecorder.stop()
      }, MAX_RECORDING_MS)
    } catch (cause) {
      cleanup(); setStatus('idle'); setError(cause instanceof Error ? cause.message : 'Microphone is unavailable.')
    }
  // The selected language applies when the captured recording is transcribed.
  }, [cleanup, transcribe])

  const stop = useCallback(() => {
    if (timer.current) clearTimeout(timer.current)
    if (recorder.current?.state === 'recording') recorder.current.stop()
  }, [])
  return { available, status, text, setText, error, limitReached, start, stop }
}
