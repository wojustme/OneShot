import { copyImage } from './clipboard'
import { BrowserWindow, clipboard, Menu, screen, type NativeImage, type Rectangle } from 'electron'
import { create, floating, inView, on, send } from './windows'
import { clamp, fit, move } from '../shared/geometry'
import { current } from './capture'
import { save } from './files'
import type { Api } from '../shared/model'

interface Pin {
  content: NativeImage | string
  original: Rectangle
  zoom: number
  rounded: boolean
  hidden: boolean
}
const pins = new Map<BrowserWindow, Pin>()
let notify = () => {}
export function pinStatus() {
  return { count: pins.size, hidden: [...pins.values()].some((p) => p.hidden) }
}
export function togglePins() {
  setHidden(!pinStatus().hidden)
}
function setHidden(hidden: boolean) {
  for (const [win, pin] of pins) {
    pin.hidden = hidden
    if (hidden) win.hide()
    else win.showInactive()
  }
  notify()
}
export function clearPins() {
  for (const pin of pins.keys()) pin.destroy()
}

export function pinImage(image: NativeImage, location?: Rectangle) {
  const { width, height } = image.getSize()
  const area = location ? screen.getDisplayMatching(location).workArea : current().workArea
  const original = location
    ? move(
        fit(
          location.width,
          location.height,
          location,
          Math.min(1, area.width / location.width, area.height / location.height),
        ),
        0,
        0,
        area,
      )
    : fit(width, height, area, Math.min(1, (area.width * 0.6) / width, (area.height * 0.6) / height))
  createPin(image, original)
}

export function pinText(text: string) {
  if (!text.trim()) throw Error('没有可以贴出的文字')
  if (text.length > 100000) throw Error('文字过长，请选取较短的段落')
  const area = current().workArea
  const width = Math.min(392, area.width)
  const lines = text.split(/\r?\n/).reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / 23)), 0)
  const height = Math.min(area.height, Math.max(132, Math.min(450, 68 + lines * 25)))
  createPin(text, fit(width, height, area))
}

function createPin(content: NativeImage | string, original: Rectangle) {
  const isText = typeof content === 'string'
  const win = create(isText ? { kind: 'pin', text: content } : { kind: 'pin', url: content.toDataURL() }, {
    ...original,
    frame: false,
    resizable: isText,
    minWidth: isText ? 230 : 1,
    minHeight: isText ? 100 : 1,
    fullscreenable: false,
    skipTaskbar: true,
    transparent: true,
    roundedCorners: false,
    backgroundColor: '#00000000',
    hasShadow: true,
  })
  floating(win, 'floating')
  const data = { content, original, zoom: 1, rounded: isText, hidden: false }
  pins.set(win, data)
  notify()
  win.once('closed', () => {
    pins.delete(win)
    notify()
  })
  win.once('ready-to-show', () => {
    if (!data.hidden && !win.isDestroyed()) win.showInactive()
  })
}
function zoom(win: BrowserWindow, delta: number) {
  const pin = pins.get(win)!
  const area = inView(win)
  const { width: w, height: h } = pin.original
  const max = Math.min(10, area.width / w, area.height / h)
  pin.zoom =
    delta === 0
      ? Math.min(1, max)
      : clamp(pin.zoom * Math.exp(-delta * 0.002), Math.min(max, Math.max(0.05, 24 / w, 24 / h)), max)
  const bounds = win.getBounds()
  const width = Math.round(w * pin.zoom),
    height = Math.round(h * pin.zoom)
  const x = Math.round(bounds.x + (bounds.width - width) / 2),
    y = Math.round(bounds.y + (bounds.height - height) / 2)
  win.setBounds(move({ x, y, width, height }, 0, 0, area))
}
export function setupPins(
  edit: (image: NativeImage) => void,
  report: (error: unknown) => void,
  changed: () => void,
) {
  notify = changed
  on('togglePins', ['home'], togglePins)
  on('nudgePin', ['pin'], (win, dx, dy) => {
    if (![dx, dy].every((v) => Number.isInteger(v) && Math.abs(v) <= 10)) return
    const { x, y } = move(win.getBounds(), dx, dy, inView(win))
    win.setPosition(x, y)
  })
  on('zoom', ['pin'], zoom)
  const origins = new WeakMap<BrowserWindow, { x: number; y: number }>()
  on('movePin', ['pin'], (win, action) => {
    const p = screen.getCursorScreenPoint()
    if (action === 'start') {
      const [x, y] = win.getPosition()
      origins.set(win, { x: x - p.x, y: y - p.y })
    } else if (action === 'end') origins.delete(win)
    else {
      const origin = origins.get(win)
      if (origin) win.setPosition(origin.x + p.x, origin.y + p.y)
    }
  })
  type Action = Parameters<Api['pin']>[0]
  async function run(win: BrowserWindow, action: Action) {
    const { content } = pins.get(win)!
    const isText = typeof content === 'string'
    switch (action) {
      case 'close':
        win.destroy()
        break
      case 'edit':
        if (!isText) edit(content)
        break
      case 'copy':
        if (isText) await clipboard.writeText(content)
        else await copyImage(content)
        break
      case 'save':
        if (!isText) await save(win, content)
        break
      case 'reset':
        zoom(win, 0)
        break
      case 'round': {
        const pin = pins.get(win)!
        pin.rounded = !pin.rounded
        send(win, { kind: 'round', rounded: pin.rounded })
        break
      }
      case 'menu': {
        const group = (label: string, key: Action) => ({
          label,
          click: () => {
            void run(win, key).catch(report)
          },
        })
        Menu.buildFromTemplate([
          group(isText ? '复制全部文字' : '复制图片', 'copy'),
          ...(isText ? [] : [group('另存为…', 'save'), group('重新标注', 'edit')]),
          group('重置大小', 'reset'),
          { ...group('圆角显示', 'round'), type: 'checkbox', checked: pins.get(win)!.rounded },
          { label: '隐藏全部贴图', click: () => setHidden(true) },
          { type: 'separator' },
          ...[1, 0.8, 0.6, 0.4].map((n) => ({
            label: '不透明度 ' + n * 100 + '%',
            type: 'radio' as const,
            checked: Math.abs(win.getOpacity() - n) < 0.01,
            click: () => win.setOpacity(n),
          })),
          { type: 'separator' },
          group('关闭贴图', 'close'),
        ]).popup({ window: win })
      }
    }
  }
  on('pin', ['pin'], run)
}
