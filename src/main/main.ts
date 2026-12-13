import { app, clipboard, dialog, nativeTheme, shell, screen } from 'electron'
import { setupFrames } from './frames'
import { setupMenus } from './menus'
import { launchedAtLogin, loginFlag, loginItem, windowsAppId } from './login'
import { readFile } from 'node:fs/promises'
import { imported, picture } from './image'
import { mac, PermissionError, recognize } from './capture'
import { copyImage, pasteContent } from './clipboard'
import { save } from './files'
import { pinImage, pinText, setupPins, pinStatus } from './pins'
import * as store from './store'
import { asset, create, on, send, show } from './windows'
import { Workflow } from './workflow'
import { shortcuts, type Capture, type Preferences } from '../shared/model'

app.name = 'OneShot'
if (process.platform === 'win32' && app.isPackaged) app.setAppUserModelId(windowsAppId)
let quitting = false
if (!app.requestSingleInstanceLock()) app.quit()
else
  app
    .whenReady()
    .then(boot)
    .catch((error) => {
      dialog.showErrorBox('OneShot', String(error))
      app.quit()
    })

function boot() {
  setupFrames()
  const background = launchedAtLogin(app)
  let prefs = store.preferences()
  let conflicts: string[] = []
  nativeTheme.themeSource = prefs.theme
  if (mac && !app.isPackaged) app.dock?.setIcon(asset('icon.png'))
  const home = create(
    { kind: 'home' },
    {
      width: 866,
      height: 628,
      minWidth: 720,
      minHeight: 520,
      paintWhenInitiallyHidden: !background,
      titleBarStyle: 'hidden',
      trafficLightPosition: { x: 20, y: 21 },
      fullscreenable: false,
      backgroundColor: nativeTheme.shouldUseDarkColors ? '#191c23' : '#f8f9fc',
    },
  )
  const workflow = new Workflow(home, () => prefs, report)
  let deferHistory = background
  function showHome() {
    show(home)
    // macOS can make the window visible without emitting a native 'show' event.
    if (deferHistory) {
      deferHistory = false
      send(home, { kind: 'refresh' })
    }
  }
  const openHome = () => (workflow.active ? workflow.focus() : showHome())
  const state = async () => {
    const items = deferHistory ? [] : await store.recent()
    // Use the latest switches even if another change arrived while reading history.
    return { prefs, conflicts, pins: pinStatus(), items, version: app.getVersion() }
  }
  function report(e: unknown) {
    showHome()
    send(home, {
      kind: 'notice',
      message: e instanceof Error ? e.message : String(e),
      permission: e instanceof PermissionError,
    })
  }
  const start = (mode: Capture, delay = 0) => workflow.start(mode, delay).catch(report)
  async function paste(pin: boolean) {
    const image = await pasteContent(pin)
    if (typeof image === 'string') pinText(image)
    else if (pin) pinImage(image)
    else workflow.editor(image.png)
  }
  const pinClipboard = () => paste(true).catch(report)
  const settings = () => {
    openHome()
    send(home, { kind: 'settings' })
  }
  const updateShortcuts = setupMenus({
    openHome,
    settings,
    start,
    pinClipboard,
    captureOrStop: () => (workflow.live ? workflow.stop() : void start('area')),
  })
  conflicts = updateShortcuts(prefs)
  if (!background) home.once('ready-to-show', showHome)
  home.on('close', (event) => {
    if (!quitting) {
      event.preventDefault()
      home.hide()
    }
  })
  app.on('second-instance', (_, argv) => {
    if (!argv.includes(loginFlag)) openHome()
  })
  app.on('activate', openHome)
  app.on('before-quit', () => {
    quitting = true
  })
  screen.on('display-removed', () => {
    if (!workflow.live) workflow.end()
  })

  on('state', ['home'], state)
  on('loginItem', ['home'], (_, enabled) => loginItem(app, enabled))
  on('thumbnail', ['home'], (_, id) => store.thumbnail(id))
  on('configure', ['home'], (_, patch: Partial<Preferences>) => {
    const next = store.savePreferences({ ...prefs, ...patch })
    const change = shortcuts.some(
      ({ key, enabled }) => next[enabled] !== prefs[enabled] || next[key] !== prefs[key],
    )
    prefs = next
    nativeTheme.themeSource = prefs.theme
    if (change) conflicts = updateShortcuts(prefs)
    return state()
  })
  on('window', ['home', 'session', 'editor', 'picker', 'countdown'], (win, action) => {
    if (action === 'close') {
      if (win === home) home.hide()
      else workflow.end()
    } else if (win === home) {
      if (action === 'minimize') home.minimize()
      if (action === 'quit') app.quit()
      if (action === 'system' && mac)
        void shell.openExternal(
          'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture',
        )
    }
  })
  on('start', ['home'], (_, mode, delay) => start(mode, delay))
  on('open', ['home'], async () => {
    const result = await dialog.showOpenDialog(home, {
      properties: ['openFile'],
      filters: [{ name: '图片', extensions: ['png', 'jpeg', 'jpg'] }],
    })
    if (!result.canceled) workflow.editor(imported(await readFile(result.filePaths[0])))
  })
  on('paste', ['home'], (_, pin) => paste(pin))
  on('edit', ['home', 'session', 'picker'], (win, data) => workflow.editor(imported(data), win !== home))
  on('history', ['home'], async (_, id, action) => {
    if (action === 'clear') store.clear()
    else if (action === 'delete') store.remove(id)
    else {
      const image = await store.getImage(id)
      if (action === 'edit') workflow.editor(image.png)
      if (action === 'pin') pinImage(image)
      if (action === 'copy') await copyImage(image)
      if (action === 'save') {
        if (!(await save(home, image))) return false
        if (prefs.saveCopy) await copyImage(image)
      }
    }
    return true
  })
  on('finish', ['editor'], (win, payload) =>
    workflow.finish(win, payload.action, picture(payload.png), payload.bounds, payload.inset),
  )
  on('text', ['editor'], async (_, value, action) => {
    if (action === 'pin') pinText(value)
    else await clipboard.writeText(value)
    workflow.end()
  })
  on('ocr', ['editor'], (_, bytes) => recognize(picture(bytes)))
  setupPins(
    (img) => workflow.editor(img.png),
    report,
    () => send(home, { kind: 'pins', pins: pinStatus() }),
  )
}
