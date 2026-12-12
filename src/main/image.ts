import type { Bytes } from '../shared/model'
import { nativeImage } from 'electron'

export type Picture = {
  png: Bytes
  width: number
  height: number
}

const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])

// Read only the PNG dimensions. The image decoder validates pixel data when displaying it.
export function dimensions(header: Buffer) {
  if (
    header.length < 24 ||
    !header.subarray(0, 8).equals(signature) ||
    header.readUInt32BE(8) !== 13 ||
    header.toString('ascii', 12, 16) !== 'IHDR'
  )
    throw Error('无法读取 PNG 图片')
  const width = header.readUInt32BE(16)
  const height = header.readUInt32BE(20)
  if (!width || !height) throw Error('图片尺寸无效')
  return { width, height }
}

export function buffer(bytes: Uint8Array) {
  if (
    !(bytes instanceof Uint8Array) ||
    !(bytes.buffer instanceof ArrayBuffer) ||
    bytes.byteLength > 128 * 1024 * 1024
  )
    throw Error('图片文件请控制在 128 MB 以内')
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
}

export function picture(bytes: Uint8Array): Picture {
  const png = buffer(bytes)
  return { png, ...dimensions(png) }
}

export function decode(bytes: Uint8Array) {
  const image = nativeImage.createFromBuffer(buffer(bytes))
  if (image.isEmpty()) throw Error('无法读取图片，请使用 PNG 或 JPEG 格式')
  return image
}

export function imported(bytes: Uint8Array) {
  const file = buffer(bytes)
  // The renderer can decode both file types directly.
  if (file.subarray(0, 8).equals(signature)) {
    dimensions(file)
    return file
  }
  if (file[0] === 0xff && file[1] === 0xd8 && file[2] === 0xff) return file
  throw Error('无法读取图片，请使用 PNG 或 JPEG 格式')
}
