import { describe, expect, it } from 'vitest'
import { assessImageQuality, qualitySampleSize } from './imageQuality'

function solid(width: number, height: number, value: number) {
  const pixels = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < width * height; i += 1) {
    pixels[i * 4] = value
    pixels[i * 4 + 1] = value
    pixels[i * 4 + 2] = value
    pixels[i * 4 + 3] = 255
  }
  return pixels
}

describe('photo quality advisories', () => {
  it('bounds large phone-photo advisory samples without upscaling', () => {
    expect(qualitySampleSize(12000, 8000)).toEqual({ width: 384, height: 256 })
    expect(qualitySampleSize(600, 900)).toEqual({ width: 256, height: 384 })
    expect(qualitySampleSize(0, 0)).toEqual({ width: 1, height: 1 })
  })

  it('flags low resolution and very dark input', () => {
    expect(assessImageQuality(400, 600, solid(400, 600, 25))).toEqual(expect.arrayContaining(['lowResolution', 'dark']))
  })

  it('flags nearly blank overexposed input and low edge detail', () => {
    expect(assessImageQuality(1000, 1400, solid(1000, 1400, 255))).toEqual(expect.arrayContaining(['bright', 'possibleBlur']))
  })

  it('does not reject a readable candidate and keeps all checks advisory', () => {
    const pixels = solid(32, 32, 220)
    for (let y = 6; y < 26; y += 1) for (let x = 6; x < 26; x += 1) {
      if ((x + y) % 2 === 0) {
        const i = (y * 32 + x) * 4
        pixels[i] = pixels[i + 1] = pixels[i + 2] = 0
      }
    }
    expect(assessImageQuality(900, 1200, pixels, 32, 32)).not.toContain('dark')
  })
})
