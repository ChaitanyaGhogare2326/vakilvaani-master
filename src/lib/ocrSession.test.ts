import { describe, expect, it, vi } from 'vitest'
import { createOcrSession, OCR_OUTPUT_WITH_BLOCKS } from './ocrSession'

describe('per-file OCR worker session', () => {
  it('requests layout blocks for date evidence crops', () => {
    expect(OCR_OUTPUT_WITH_BLOCKS).toEqual({ blocks: true })
  })

  it('creates one worker lazily, reuses it for all pages, and terminates it once', async () => {
    const recognize = vi.fn(async (page: string) => ({ text: `text:${page}` }))
    const terminate = vi.fn(async () => {})
    const createWorker = vi.fn(async () => ({ recognize, terminate }))
    const session = createOcrSession(createWorker)

    expect(createWorker).not.toHaveBeenCalled()
    const firstWorker = await session.getWorker()
    const secondWorker = await session.getWorker()
    expect(secondWorker).toBe(firstWorker)
    expect(await firstWorker.recognize('page-1')).toEqual({ text: 'text:page-1' })
    expect(await secondWorker.recognize('page-2')).toEqual({ text: 'text:page-2' })
    expect(createWorker).toHaveBeenCalledTimes(1)

    await session.close()
    await session.close()
    expect(terminate).toHaveBeenCalledTimes(1)
    await expect(session.getWorker()).rejects.toThrow('OCR session is closed')
  })

  it('closes a worker whose initialization is still pending', async () => {
    let resolveWorker: ((worker: { terminate: () => Promise<void> }) => void) | undefined
    const pendingWorker = new Promise<{ terminate: () => Promise<void> }>((resolve) => { resolveWorker = resolve })
    const session = createOcrSession(() => pendingWorker)
    const initializing = session.getWorker()
    const closed = session.close()
    const terminate = vi.fn(async () => {})
    resolveWorker?.({ terminate })

    await expect(initializing).rejects.toThrow('OCR session is closed')
    await closed
    expect(terminate).toHaveBeenCalledTimes(1)
  })
})
