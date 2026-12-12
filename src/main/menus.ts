import { app, globalShortcut, Menu, nativeImage, Tray } from 'electron'
import type { Capture, Preferences } from '../shared/model'
import { mac } from './capture'
import { clearPins, togglePins } from './pins'
import { asset } from './windows'

type MenuActions = {
  openHome(): void
  settings(): void
  captureOrStop(): void
  start(mode: Capture, delay?: number): void
  pinClipboard(): void
}

export function setupMenus({ openHome, settings, captureOrStop, start, pinClipboard }: MenuActions) {
  const icon = nativeImage.createFromPath(asset(mac ? 'trayTemplate.png' : 'icon.png'))
  const tray = new Tray(mac ? icon : icon.resize({ width: 32 }))
  tray.setToolTip('OneShot')
  if (!mac) tray.on('click', openHome)

  function updateShortcuts(prefs: Preferences) {
    globalShortcut.unregisterAll()
    const conflicts: string[] = []
    const register = (key: string, run: () => void) => {
      try {
        if (!globalShortcut.register(key, run)) conflicts.push(key)
      } catch {
        conflicts.push(key)
      }
    }
    register(prefs.captureKey, captureOrStop)
    register(prefs.pinKey, pinClipboard)
    register(prefs.toggleKey, togglePins)
    const shortcut = (key: string) => ({ accelerator: key, registerAccelerator: false })
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: '打开 OneShot', click: openHome },
        { type: 'separator' },
        {
          label: '区域截图 / 结束录制',
          ...shortcut(prefs.captureKey),
          click: captureOrStop,
        },
        { label: '窗口截图', click: () => void start('window') },
        { label: '全屏截图', click: () => void start('full') },
        { label: '延时 3 秒截图', click: () => void start('area', 3) },
        { type: 'separator' },
        { label: '剪贴板贴图', ...shortcut(prefs.pinKey), click: pinClipboard },
        { label: '隐藏 / 显示全部贴图', ...shortcut(prefs.toggleKey), click: togglePins },
        { label: '关闭所有贴图', click: clearPins },
        { type: 'separator' },
        { label: '偏好设置…', click: settings },
        { label: '退出 OneShot', click: () => app.quit() },
      ]),
    )
    return conflicts
  }
  Menu.setApplicationMenu(
    mac
      ? Menu.buildFromTemplate([
          {
            label: 'OneShot',
            submenu: [
              { label: '偏好设置…', accelerator: 'Command+,', click: settings },
              { type: 'separator' },
              { role: 'hide' },
              { role: 'quit' },
            ],
          },
          {
            label: '编辑',
            submenu: [
              { role: 'undo' },
              { role: 'redo' },
              { type: 'separator' },
              { role: 'cut' },
              { role: 'copy' },
              { role: 'paste' },
              { role: 'selectAll' },
            ],
          },
          {
            label: '窗口',
            submenu: [{ role: 'minimize' }, { role: 'close' }, { label: '打开 OneShot', click: openHome }],
          },
        ])
      : null,
  )
  app.on('will-quit', () => globalShortcut.unregisterAll())
  return updateShortcuts
}
