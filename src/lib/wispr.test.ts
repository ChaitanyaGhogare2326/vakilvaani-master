import { afterEach, describe, expect, it, vi } from 'vitest'
import { encodeMonoWav16k } from './wispr'

afterEach(() => vi.unstubAllGlobals())

describe('Wispr WAV conversion', () => {
  it('renders decoded audio to mono 16 kHz and encodes 16-bit PCM WAV', async () => {
    const renderedSamples = new Float32Array([0, -1, 1, 0.5])
    const render = { length: 4, getChannelData: vi.fn(() => renderedSamples) }
    let constructorArgs: unknown[] = []
    const source = { buffer: null as AudioBuffer | null, connect: vi.fn(), start: vi.fn() }
    class MockOfflineAudioContext {
      destination = {}
      constructor(channels: number, length: number, sampleRate: number) { constructorArgs = [channels, length, sampleRate] }
      createBufferSource() { return source }
      startRendering() { return Promise.resolve(render as unknown as AudioBuffer) }
    }
    vi.stubGlobal('OfflineAudioContext', MockOfflineAudioContext)
    const decoded = { duration: 4.00001, numberOfChannels: 2 } as AudioBuffer

    const wav = await encodeMonoWav16k(decoded)
    const view = new DataView(wav)
    expect(constructorArgs).toEqual([1, Math.ceil(decoded.duration * 16000), 16000])
    expect(source.buffer).toBe(decoded)
    expect(source.connect).toHaveBeenCalledOnce()
    expect(source.start).toHaveBeenCalledWith(0)
    expect(render.getChannelData).toHaveBeenCalledWith(0)
    expect(String.fromCharCode(...new Uint8Array(wav.slice(0, 4)))).toBe('RIFF')
    expect(String.fromCharCode(...new Uint8Array(wav.slice(8, 12)))).toBe('WAVE')
    expect(view.getUint16(20, true)).toBe(1)
    expect(view.getUint16(22, true)).toBe(1)
    expect(view.getUint32(24, true)).toBe(16000)
    expect(view.getUint32(28, true)).toBe(32000)
    expect(view.getUint16(32, true)).toBe(2)
    expect(view.getUint16(34, true)).toBe(16)
    expect(view.getUint32(40, true)).toBe(renderedSamples.length * 2)
    expect(view.getInt16(46, true)).toBe(-32768)
    expect(view.getInt16(48, true)).toBe(32767)
    expect(wav.byteLength).toBe(44 + renderedSamples.length * 2)
  })
})
