import { describe, expect, it } from 'vitest'
import { encodeMonoWav16k } from './wispr'

describe('Wispr WAV conversion', () => {
  it('mixes stereo to mono and encodes 16 kHz 16-bit PCM', () => {
    const left = new Float32Array(48000).fill(0.5)
    const right = new Float32Array(48000).fill(-0.5)
    const wav = encodeMonoWav16k([left, right], 48000)
    const view = new DataView(wav)
    expect(String.fromCharCode(...new Uint8Array(wav.slice(0, 4)))).toBe('RIFF')
    expect(String.fromCharCode(...new Uint8Array(wav.slice(8, 12)))).toBe('WAVE')
    expect(view.getUint16(22, true)).toBe(1)
    expect(view.getUint32(24, true)).toBe(16000)
    expect(view.getUint16(34, true)).toBe(16)
    expect(wav.byteLength).toBe(44 + 16000 * 2)
  })
})
