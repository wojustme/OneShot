import {
  app,
  desktopCapturer,
  nativeImage,
  screen,
  systemPreferences,
  type Display,
  type NativeImage,
} from 'electron'
import { execFile } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Rect } from '../shared/model'
import { pixels } from '../shared/geometry'

export class PermissionError extends Error {
  constructor() {
    super('请在“隐私与安全性 → 屏幕与系统音频录制”中允许 OneShot 录制屏幕，再退出并重新打开应用。')
  }
}
export const mac = process.platform === 'darwin'
function checkPermission() {
  if (mac && ['denied', 'restricted'].includes(systemPreferences.getMediaAccessStatus('screen')))
    throw new PermissionError()
}

async function sources(type: 'screen' | 'window', width: number, height: number) {
  checkPermission()
  try {
    const result = await desktopCapturer.getSources({ types: [type], thumbnailSize: { width, height } })
    checkPermission()
    return result
  } catch (error) {
    checkPermission()
    throw error
  }
}

export function current() {
  return screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
}
export function localBounds(display: Display) {
  return { ...display.bounds, x: 0, y: 0 }
}

export async function displays(targets: Display[]) {
  const width = Math.max(...targets.map((d) => Math.round(d.bounds.width * d.scaleFactor)))
  const height = Math.max(...targets.map((d) => Math.round(d.bounds.height * d.scaleFactor)))
  const list = await sources('screen', width, height)
  return targets.map((display) => {
    const source =
      list.find((s) => s.display_id === String(display.id)) ??
      (list.length === 1 && targets.length === 1 ? list[0] : undefined)
    if (!source || source.thumbnail.isEmpty()) throw Error('无法获取屏幕画面，请检查显示器连接和录屏权限')
    const expected = Math.round(display.bounds.width * display.scaleFactor)
    const image =
      source.thumbnail.getSize().width > expected
        ? source.thumbnail.resize({ width: expected })
        : source.thumbnail
    return { display, image, id: source.id }
  })
}
export async function region(display: Display, rect: Rect) {
  const [{ image }] = await displays([display])
  const { width, height } = image.getSize()
  return image.crop(pixels(rect, localBounds(display), width, height)).toDataURL()
}
export async function windowChoices() {
  const list = await sources('window', 480, 300)
  return list
    .filter((w) => w.name && !w.thumbnail.isEmpty() && !w.id.endsWith(':1'))
    .map((w) => ({
      id: w.id,
      title: w.name,
      url: w.thumbnail.toDataURL(),
    }))
}
export async function captureWindows(ids: string[]) {
  if (!Array.isArray(ids) || !ids.length || ids.length > 6 || new Set(ids).size !== ids.length)
    throw Error('请选择 1 到 6 个窗口')
  const all = screen.getAllDisplays()
  const size = Math.max(...all.map((d) => Math.max(d.size.width, d.size.height) * d.scaleFactor))
  const list = await sources('window', Math.round(size), Math.round(size))
  return ids.map((id) => {
    const source = list.find((w) => w.id === id && !w.id.endsWith(':1'))
    if (!source || source.thumbnail.isEmpty()) throw Error('所选窗口已关闭或无法截图，请重新选择')
    return source.thumbnail
  })
}
export function decode(bytes: Uint8Array) {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength > 128 * 1024 * 1024)
    throw Error('图片文件请控制在 128 MB 以内')
  const image = nativeImage.createFromBuffer(Buffer.from(bytes))
  if (image.isEmpty()) throw Error('无法读取图片，请使用 PNG 或 JPEG 格式')
  return image
}
export async function recognize(image: NativeImage): Promise<string> {
  const native = app.isPackaged ? process.resourcesPath : join(app.getAppPath(), mac ? 'dist' : 'native')
  const command = mac
    ? join(native, 'ocr-mac')
    : join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  const args = mac
    ? []
    : ['-NoProfile', '-NonInteractive', '-Command', readFileSync(join(native, 'ocr.ps1'), 'utf8')]
  const { width, height } = image.getSize()
  const input =
    Math.max(width, height) > 4000 ? image.resize(width > height ? { width: 4000 } : { height: 4000 }) : image
  return new Promise((resolve, reject) => {
    const proc = execFile(
      command,
      args,
      { encoding: 'utf8', windowsHide: true, timeout: 45000, maxBuffer: 4 * 1024 * 1024 },
      (err, stdout) => {
        if (err)
          reject(
            Error(
              mac
                ? '文字识别失败，请缩小选区再试'
                : '文字识别失败，请检查系统 OCR 语言包和 PowerShell 可用性',
            ),
          )
        else resolve(stdout.trim())
      },
    )
    proc.stdin?.on('error', () => {})
    proc.stdin?.end(input.toPNG())
  })
}
