import { protocol, type BrowserWindow, type NativeImage } from 'electron'
import { randomUUID } from 'node:crypto'
import type { Bytes } from '../shared/model'

export type Frame = Bytes | NativeImage
const frames = new Map<string, Frame>()
const scheme = 'oneshot-frame'
protocol.registerSchemesAsPrivileged([
  { scheme, privileges: { standard: true, secure: true, corsEnabled: true } },
])

// Hand each local document a single-use image URL, never a file path.
export function frameURL(win: BrowserWindow, frame: Frame) {
  const url = scheme + '://local/' + randomUUID()
  frames.set(url, frame)
  win.once('closed', () => frames.delete(url))
  return url
}

export function setupFrames() {
  protocol.handle(scheme, (request) => {
    const origin = request.headers.get('origin')
    const frame = frames.get(request.url)
    if (!frame || request.method !== 'GET' || (origin && origin !== 'file://' && origin !== 'null'))
      return new Response(null, { status: 404 })
    frames.delete(request.url)
    const headers = { 'Access-Control-Allow-Origin': origin || '*', 'Cache-Control': 'no-store' }
    if (frame instanceof Uint8Array) {
      const type = frame[0] === 0xff ? 'image/jpeg' : 'image/png'
      return new Response(frame, { headers: { ...headers, 'Content-Type': type } })
    }
    const { width, height } = frame.getSize()
    const bgra = frame.toBitmap()
    if (bgra.length !== width * height * 4) {
      return new Response(new Uint8Array(frame.toPNG()), {
        headers: { ...headers, 'Content-Type': 'image/png' },
      })
    }
    const header = bitmapHeader(width, height)
    let offset = 0
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(header)
      },
      pull(controller) {
        const chunk = bgra.subarray(offset, offset + 256 * 1024)
        controller.enqueue(chunk)
        offset += chunk.length
        if (offset === bgra.length) controller.close()
      },
    })
    return new Response(body, {
      headers: {
        ...headers,
        'Content-Type': 'image/bmp',
        'Content-Length': String(header.length + bgra.length),
      },
    })
  })
}

// A top-down 32-bit BMP wraps opaque desktop pixels without a full PNG encoding pass.
function bitmapHeader(width: number, height: number) {
  const header = Buffer.alloc(54)
  header.write('BM')
  header.writeUInt32LE(header.length + width * height * 4, 2)
  header.writeUInt32LE(header.length, 10)
  header.writeUInt32LE(40, 14)
  header.writeInt32LE(width, 18)
  header.writeInt32LE(-height, 22)
  header.writeUInt16LE(1, 26)
  header.writeUInt16LE(32, 28)
  header.writeUInt32LE(width * height * 4, 34)
  return header
}
