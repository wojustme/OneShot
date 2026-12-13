import type { Frame } from './frames'
import { buffer, type Picture } from './image'
import { copyImage } from './clipboard'
import { BrowserWindow, screen, session, desktopCapturer, globalShortcut, type Display } from 'electron'
import { setTimeout as wait } from 'node:timers/promises'
import { bottom, right, clamp } from '../shared/geometry'
import type { Capture, Mode, Output, Preferences, Rect } from '../shared/model'
import { captureWindows, current, displays, localBounds, region, windowChoices } from './capture'
import { create, floating, on, overlay, send, show } from './windows'
import { pinImage } from './pins'
import { remember } from './store'
import { destination, save } from './files'
import { VideoWriter } from './video'

export class Workflow {
  private group = new Map<BrowserWindow, Display | null>()
  private sessionInfo?: { mode: Mode; display: Display; crop: Rect; win: BrowserWindow; writer?: VideoWriter }
  private restore: 'active' | 'inactive' | null = null
  private pending = false
  private previous?: { displayId: number; bounds: Rect }

  constructor(
    private home: BrowserWindow,
    private prefs: () => Preferences,
    private report: (e: unknown) => void,
  ) {
    on('claim', ['editor'], (win) => {
      if (!this.group.get(win)) return
      this.closeOthers(win)
      win.focus()
    })
    on('recall', ['editor'], (sender) => {
      const previous = this.previous
      if (!previous || !this.group.get(sender)) throw Error('本次启动后还没有完成过屏幕截图')
      const match = [...this.group].find(([, d]) => d?.id === previous.displayId)
      if (!match || !match[1]) throw Error('上次截图所在的显示器未连接')
      const [target, display] = match
      if (right(previous.bounds) > display.size.width || bottom(previous.bounds) > display.size.height)
        throw Error('显示器尺寸已变化，请重新框选')
      show(target)
      send(target, { kind: 'recall', bounds: previous.bounds })
    })
    on('choose', ['picker'], async (win, ids) => {
      const images = await captureWindows(ids)
      if (win.isDestroyed()) return []
      if (images.length === 1) {
        this.editor(buffer(images[0].toPNG()), true)
        return []
      }
      return images.map((image) => buffer(image.toPNG()))
    })
    on('session', ['editor'], (win, mode, crop, firstFrame) => this.begin(win, mode, crop, firstFrame))
    on('nextFrame', ['session'], async (win) => {
      const info = this.sessionInfo
      if (!info || info.mode !== 'scroll' || info.win !== win) throw Error('长截图已结束')
      win.hide()
      await wait(160)
      try {
        return await region(info.display, info.crop)
      } finally {
        if (!win.isDestroyed()) win.showInactive()
      }
    })
    on('recording', ['session'], (win, live) => {
      const info = this.sessionInfo
      if (!info || info.mode !== 'record') return
      const { crop, display } = info
      const bounds = win.getBounds()
      const x = bounds.x - display.bounds.x,
        y = bounds.y - display.bounds.y
      if (!live) show(win)
      else if (x < right(crop) && x + bounds.width > crop.x && y < bottom(crop) && y + bounds.height > crop.y)
        win.hide()
    })
    on('saveVideo', ['session'], async (win, size) => {
      const info = this.sessionInfo
      if (info?.mode !== 'record' || info.win !== win || info.writer) throw Error('没有正在进行的录屏')
      const path = await destination(win, true)
      if (!path || win.isDestroyed()) return false
      const writer = await VideoWriter.create(path, size)
      if (this.sessionInfo !== info || info.writer) {
        await writer.abort()
        return false
      }
      info.writer = writer
      return true
    })
    on('videoChunk', ['session'], async (win, chunk) => {
      const info = this.sessionInfo
      if (!info?.writer || info.win !== win) throw Error('保存已结束')
      if (chunk === null) {
        await info.writer.abort()
        info.writer = undefined
        return
      }
      if ((await info.writer.write(chunk)) && info === this.sessionInfo) this.end()
    })
    session.defaultSession.setDisplayMediaRequestHandler(async (request, callback) => {
      const info = this.sessionInfo
      if (info?.mode !== 'record' || request.frame !== info.win.webContents.mainFrame) {
        callback({})
        return
      }
      try {
        const list = await desktopCapturer.getSources({
          types: ['screen'],
          thumbnailSize: { width: 0, height: 0 },
        })
        const video =
          list.find((s) => s.display_id === String(info.display.id)) ??
          (list.length === 1 ? list[0] : undefined)
        callback(video && info === this.sessionInfo ? { video } : {})
      } catch {
        callback({})
      }
    })
  }

  private track(win: BrowserWindow, display: Display | null = null) {
    this.group.set(win, display)
    win.once('closed', () => {
      if (this.group.has(win)) this.end()
    })
  }
  private closeOthers(keep?: BrowserWindow) {
    for (const win of this.group.keys()) {
      if (keep === win) continue
      this.group.delete(win)
      if (!win.isDestroyed()) win.destroy()
    }
  }

  private closeSession() {
    void this.sessionInfo?.writer?.abort().catch(this.report)
    this.sessionInfo = undefined
    this.closeOthers()
  }

  end() {
    this.closeSession()
    if (this.restore && !this.home.isDestroyed()) {
      if (this.restore === 'active') show(this.home)
      else this.home.showInactive()
    }
    this.restore = null
  }

  get active() {
    return this.pending || this.group.size > 0
  }
  get live() {
    return !!this.sessionInfo
  }
  stop() {
    if (this.sessionInfo) send(this.sessionInfo.win, { kind: 'stop' })
  }
  focus() {
    const win = this.group.keys().next().value
    if (win) show(win)
  }
  private hideHome() {
    if (this.home.isVisible() && !this.home.isMinimized()) {
      this.restore = this.home.isFocused() ? 'active' : 'inactive'
      this.home.hide()
    }
  }
  async start(mode: Capture, delay = 0) {
    if (this.active) return this.focus()
    this.pending = true
    this.hideHome()
    try {
      if (delay > 0) {
        const area = current().workArea
        const ms = 1000 * clamp(delay, 1, 10)
        const hud = create(
          { kind: 'countdown', deadline: Date.now() + ms },
          {
            x: Math.round(area.x + area.width / 2 - 95),
            y: area.y + 32,
            width: 190,
            height: 44,
            frame: false,
            resizable: false,
            skipTaskbar: true,
            fullscreenable: false,
            backgroundColor: '#20242d',
          },
        )
        floating(hud)
        this.track(hud)
        hud.once('ready-to-show', () => {
          if (!hud.isDestroyed()) hud.showInactive()
        })
        const elapsed = await new Promise<boolean>((resolve) => {
          const timer = setTimeout(() => resolve(true), ms)
          hud.once('closed', () => {
            clearTimeout(timer)
            resolve(false)
          })
        })
        if (!elapsed) return
        this.closeOthers()
      }
      // Wait for our own UI to leave the screen only when it was visible.
      if (this.restore || delay > 0) await wait(180)
      if (mode === 'window') {
        const choices = await windowChoices()
        if (!choices.length) throw Error('没有可截取的窗口，请先打开要截图的窗口')
        const win = create(
          { kind: 'picker', choices },
          {
            width: 780,
            height: 560,
            minWidth: 530,
            minHeight: 410,
            title: '选择要截取的窗口',
            fullscreenable: false,
          },
        )
        this.track(win)
        win.once('ready-to-show', () => show(win))
        return
      }
      const primary = current()
      const list = await displays(mode === 'full' ? [primary] : screen.getAllDisplays())
      for (const { display, image } of list) {
        const win = overlay(display, image, mode === 'full', this.prefs().magnifier)
        this.track(win, display)
        win.once('ready-to-show', () => {
          if (win.isDestroyed()) return
          if (display.id === primary.id) show(win)
          else win.showInactive()
        })
      }
    } catch (e) {
      this.end()
      throw e
    } finally {
      this.pending = false
    }
  }

  editor(source: Frame, fromSession = false) {
    if (fromSession) {
      this.closeSession()
    } else {
      if (this.active) return this.focus()
      this.hideHome()
    }
    const area = current().workArea
    const w = Math.min(area.width, Math.max(820, Math.round(area.width * 0.78)))
    const h = Math.min(area.height, Math.max(560, Math.round(area.height * 0.83)))
    const win = create(
      { kind: 'editor', screen: false, source, selectAll: true, magnifier: false },
      {
        width: w,
        height: h,
        x: Math.round(area.x + (area.width - w) / 2),
        y: Math.round(area.y + (area.height - h) / 2),
        title: '图片标注',
        backgroundColor: '#24272f',
        resizable: false,
        fullscreenable: false,
      },
    )
    this.track(win)
    win.once('ready-to-show', () => show(win))
  }

  async finish(win: BrowserWindow, kind: Output, image: Picture, position: Rect, inset = 0) {
    const display = this.group.get(win)
    const prefs = this.prefs()
    if (kind === 'save' && !(await save(win, image))) return false
    if (kind === 'pin') {
      // Keep the selected content at its original position when a styled image adds a margin.
      const pad = display ? Math.round(inset / display.scaleFactor) : 0
      const bounds = display
        ? {
            x: display.bounds.x + position.x - pad,
            y: display.bounds.y + position.y - pad,
            width: position.width + pad * 2,
            height: position.height + pad * 2,
          }
        : undefined
      pinImage(image, bounds)
    }
    if (kind === 'copy' || (kind === 'save' && prefs.saveCopy) || (kind === 'pin' && prefs.pinCopy))
      await copyImage(image)
    if (display) this.previous = { displayId: display.id, bounds: position }
    if (prefs.history) {
      try {
        await remember(image)
        send(this.home, { kind: 'refresh' })
      } catch {
        this.report(Error('操作已完成，但无法写入本地历史记录。请检查剩余空间。'))
      }
    }
    this.end()
    return true
  }

  private async begin(win: BrowserWindow, mode: Mode, crop: Rect, firstFrame?: Uint8Array<ArrayBuffer>) {
    const display = this.group.get(win)
    if (!display || !['record', 'scroll'].includes(mode)) throw Error('请重新框选屏幕区域')
    const { width, height } = display.size
    if (
      crop.x < 0 ||
      crop.y < 0 ||
      right(crop) > width ||
      bottom(crop) > height ||
      crop.width < 32 ||
      crop.height < 32
    )
      throw Error('请框选更大的区域')
    this.previous = { displayId: display.id, bounds: crop }
    const size = { width: mode === 'record' ? 316 : 414, height: mode === 'record' ? 58 : 84 }
    const { workArea, bounds } = display
    const top = bounds.y + crop.y,
      left = bounds.x + crop.x
    const x = clamp(
      Math.round(left + (crop.width - size.width) / 2),
      workArea.x,
      right(workArea) - size.width,
    )
    const y =
      top + crop.height + size.height + 10 <= bottom(workArea)
        ? top + crop.height + 10
        : clamp(top - size.height - 10, workArea.y, bottom(workArea) - size.height)
    this.closeOthers()
    const { captureKeyEnabled, captureKey } = this.prefs()
    const control = create(
      {
        kind: 'session',
        mode,
        crop,
        firstFrame,
        size: localBounds(display),
        captureShortcutActive: captureKeyEnabled && globalShortcut.isRegistered(captureKey),
      },
      {
        ...size,
        hasShadow: false,
        x,
        y,
        frame: false,
        skipTaskbar: true,
        resizable: false,
        fullscreenable: false,
        backgroundColor: '#20242d',
      },
    )
    floating(control)
    this.track(control)
    this.sessionInfo = { mode, display, crop, win: control }
    control.once('ready-to-show', () => show(control))
  }
}
