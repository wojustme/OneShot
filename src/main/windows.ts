import {
  app,
  BrowserWindow,
  screen,
  ipcMain,
  type BrowserWindowConstructorOptions,
  type Display,
} from 'electron'
import { join } from 'node:path'
import type { Api, Init, Signal } from '../shared/model'
import { frameURL, type Frame } from './frames'
import { mac } from './capture'

const windows = new Map<BrowserWindow, Init>()
export const asset = (s: string) => join(__dirname, s)
export function send(win: BrowserWindow, signal: Signal) {
  if (!win.isDestroyed()) win.webContents.send('oneshot:event', signal)
}
export function create(data: Init<Frame>, options: BrowserWindowConstructorOptions) {
  const win = new BrowserWindow({
    title: 'OneShot',
    show: false,
    backgroundColor: '#f8f9fc',
    autoHideMenuBar: true,
    icon: asset('icon.png'),
    ...options,
    webPreferences: {
      preload: asset('preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      backgroundThrottling: data.kind !== 'session',
    },
  })
  windows.set(win, 'source' in data ? { ...data, source: frameURL(win, data.source) } : data)
  win.once('closed', () => windows.delete(win))
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  win.webContents.on('render-process-gone', () => {
    if (!win.isDestroyed()) win.destroy()
  })
  void win.loadFile(asset('index.html'))
  return win
}

export function floating(win: BrowserWindow, level: 'screen-saver' | 'floating' = 'screen-saver') {
  win.setAlwaysOnTop(true, level)
  if (mac) win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })
}
export function overlay(display: Display, source: Frame, selectAll: boolean, magnifier: boolean) {
  const win = create(
    { kind: 'editor', screen: true, source, selectAll, magnifier },
    {
      ...display.bounds,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      enableLargerThanScreen: true,
      roundedCorners: false,
      hasShadow: false,
      resizable: false,
      movable: false,
      skipTaskbar: true,
      fullscreenable: false,
    },
  )
  floating(win)
  win.setBounds(display.bounds)
  return win
}

type Method<K extends keyof Api> = (
  win: BrowserWindow,
  ...args: Parameters<Api[K]>
) => ReturnType<Api[K]> | Awaited<ReturnType<Api[K]>>
export function on<K extends keyof Api>(name: K, kinds: Init['kind'][], method: Method<K>) {
  ipcMain.handle('oneshot:' + name, (event, ...args) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    const page = win && windows.get(win)
    if (!win || !page || event.senderFrame !== win.webContents.mainFrame || !kinds.includes(page.kind))
      throw Error('操作不可用')
    return method(win, ...(args as Parameters<Api[K]>))
  })
}
on('init', ['editor', 'picker', 'home', 'pin', 'session', 'countdown'], (win) => windows.get(win)!)
export function show(win: BrowserWindow) {
  if (win.isDestroyed()) return
  if (win.isMinimized()) win.restore()
  if (mac) app.focus({ steal: true })
  win.show()
  win.focus()
}
export function inView(win: BrowserWindow) {
  return screen.getDisplayMatching(win.getBounds()).workArea
}
