import { app, globalShortcut, Menu, nativeImage, Tray } from 'electron'
import { shortcuts, type Capture, type Preferences, type ShortcutKey } from '../shared/model'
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

  const handlers = { captureKey: captureOrStop, pinKey: pinClipboard, toggleKey: togglePins }
  const registered = new Map<ShortcutKey, string>()
  function updateShortcuts(prefs: Preferences) {
    // Release changed bindings first so that two actions can swap shortcuts.
    for (const { key, enabled } of shortcuts) {
      const previous = registered.get(key)
      if (previous && (!prefs[enabled] || prefs[key] !== previous)) {
        globalShortcut.unregister(previous)
        registered.delete(key)
      }
    }
    const conflicts: string[] = []
    const [capture, pin, toggle] = shortcuts.map(({ key, enabled, label }) => {
      const click = handlers[key]
      if (prefs[enabled] && !registered.has(key)) {
        try {
          if (globalShortcut.register(prefs[key], click)) registered.set(key, prefs[key])
        } catch {
          // Electron can either reject a binding or throw for an invalid accelerator.
        }
        if (!registered.has(key)) conflicts.push(prefs[key])
      }
      return { label, click, accelerator: registered.get(key), registerAccelerator: false }
    })
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: '打开 OneShot', click: openHome },
        { type: 'separator' },
        capture,
        { label: '窗口截图', click: () => void start('window') },
        { label: '全屏截图', click: () => void start('full') },
        { label: '延时 3 秒截图', click: () => void start('area', 3) },
        { type: 'separator' },
        pin,
        toggle,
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
