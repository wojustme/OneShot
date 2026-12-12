import { randomUUID } from 'node:crypto'
import { open, rename, unlink, type FileHandle } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { videoChunkSize } from '../shared/model.ts'

// A cancelled or interrupted transfer must leave an existing destination intact.
export class VideoWriter {
  private readonly target: string
  private readonly temporary: string
  private readonly file: FileHandle
  private remaining: number
  private writing = false
  private closed = false

  static async create(target: string, size: number) {
    if (!Number.isSafeInteger(size) || size <= 0) throw Error('录屏大小无效')
    const temporary = join(dirname(target), '.oneshot-' + randomUUID() + '.tmp')
    const file = await open(temporary, 'wx', 0o600)
    return new VideoWriter(target, temporary, file, size)
  }
  private constructor(target: string, temporary: string, file: FileHandle, size: number) {
    this.target = target
    this.temporary = temporary
    this.file = file
    this.remaining = size
  }

  async abort() {
    if (this.closed) return
    this.closed = true
    try {
      await this.file.close()
    } finally {
      await unlink(this.temporary).catch(() => {})
    }
  }
  async write(chunk: Uint8Array) {
    if (this.closed || this.writing) throw Error('录屏写入状态无效')
    this.writing = true
    try {
      if (
        !(chunk instanceof Uint8Array) ||
        !chunk.length ||
        chunk.length > Math.min(this.remaining, videoChunkSize)
      )
        throw Error('录屏数据无效')
      await this.file.writeFile(chunk)
      this.remaining -= chunk.length
      if (this.remaining) return false
      await this.file.close()
      if (this.closed) throw Error('保存已取消')
      await rename(this.temporary, this.target)
      this.closed = true
      return true
    } catch (error) {
      await this.abort()
      throw error
    } finally {
      this.writing = false
    }
  }
}
