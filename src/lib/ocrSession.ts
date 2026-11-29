export interface OcrSession<W> {
  getWorker(): Promise<W>
  close(): Promise<void>
}

/** Text plus layout geometry is required for source-linked date evidence crops. */
export const OCR_OUTPUT_WITH_BLOCKS = { blocks: true } as const

/** Lazily create one OCR worker for a file and guarantee it is terminated when that file finishes. */
export function createOcrSession<W extends { terminate: () => Promise<unknown> }>(createWorker: () => Promise<W>): OcrSession<W> {
  let worker: W | null = null
  let creating: Promise<W> | null = null
  let closed = false

  return {
    async getWorker() {
      if (closed) throw new Error('OCR session is closed')
      if (worker) return worker
      creating ??= createWorker()
      const created = await creating
      if (closed) throw new Error('OCR session is closed')
      worker = created
      return worker
    },
    async close() {
      if (closed) return
      closed = true
      try {
        const current = worker ?? (creating ? await creating : null)
        await current?.terminate()
      } catch {
        // Cleanup is best-effort and must not hide the recognition error or result.
      } finally {
        worker = null
        creating = null
      }
    },
  }
}
