export type ImageQualityIssue = 'lowResolution' | 'dark' | 'bright' | 'possibleBlur'

export interface QualitySampleSize { width: number; height: number }

/** Keep advisory pixel sampling bounded so large phone photos do not need a second full-size canvas. */
export function qualitySampleSize(sourceWidth: number, sourceHeight: number, maxDimension = 384): QualitySampleSize {
  const width = Number.isFinite(sourceWidth) && sourceWidth > 0 ? sourceWidth : 1
  const height = Number.isFinite(sourceHeight) && sourceHeight > 0 ? sourceHeight : 1
  const bound = Number.isFinite(maxDimension) && maxDimension > 0 ? maxDimension : 384
  const scale = Math.min(1, bound / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

/** Lightweight advisory checks for a downscaled grayscale/RGBA photo. These thresholds are not calibrated. */
export function assessImageQuality(sourceWidth: number, sourceHeight: number, rgba: Uint8ClampedArray, sampleWidth = sourceWidth, sampleHeight = sourceHeight): ImageQualityIssue[] {
  const issues: ImageQualityIssue[] = []
  if (Math.min(sourceWidth, sourceHeight) < 720) issues.push('lowResolution')
  const pixels = Math.min(Math.floor(rgba.length / 4), sampleWidth * sampleHeight)
  if (!pixels) return issues

  let luminanceTotal = 0
  let nearWhite = 0
  for (let i = 0; i < pixels; i += 1) {
    const offset = i * 4
    const luminance = 0.2126 * rgba[offset] + 0.7152 * rgba[offset + 1] + 0.0722 * rgba[offset + 2]
    luminanceTotal += luminance
    if (luminance >= 250) nearWhite += 1
  }
  const mean = luminanceTotal / pixels
  if (mean < 65) issues.push('dark')
  if (mean > 235 && nearWhite / pixels > 0.985) issues.push('bright')

  // A simple Laplacian variance catches only very soft/flat images. This is a warning, never a rejection.
  const gray = new Uint8Array(pixels)
  for (let i = 0; i < pixels; i += 1) {
    const offset = i * 4
    gray[i] = Math.round(0.2126 * rgba[offset] + 0.7152 * rgba[offset + 1] + 0.0722 * rgba[offset + 2])
  }
  const laplacian: number[] = []
  for (let y = 1; y < sampleHeight - 1; y += 2) {
    for (let x = 1; x < sampleWidth - 1; x += 2) {
      const i = y * sampleWidth + x
      if (i + sampleWidth >= pixels) continue
      laplacian.push(gray[i - sampleWidth] + gray[i + sampleWidth] + gray[i - 1] + gray[i + 1] - 4 * gray[i])
    }
  }
  const edgeMean = laplacian.reduce((sum, value) => sum + value, 0) / Math.max(1, laplacian.length)
  const edgeVariance = laplacian.reduce((sum, value) => sum + (value - edgeMean) ** 2, 0) / Math.max(1, laplacian.length)
  if (edgeVariance < 18) issues.push('possibleBlur')
  return issues
}
