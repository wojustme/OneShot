import { actions } from './actions.mjs'
import { launch } from './launch.mjs'
import { resolve } from 'node:path'
import { readFileSync, rmSync } from 'node:fs'
import assert from 'node:assert/strict'

const { app, home, shutdown } = await launch(process.argv[2])
const filename = resolve('.test-data', 'export.png')
const { errors, until, next, closing, drag } = actions(app)
try {
  await home.waitForSelector('.capture')
  // Use a private clipboard so the developer's clipboard is unchanged.
  await app.evaluate(({ dialog, clipboard }, path) => {
    globalThis.testItems = []
    clipboard.write = async (items) => {
      globalThis.testItems = items
    }
    clipboard.read = async () => globalThis.testItems
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: path })
  }, filename)
  await home.getByLabel('偏好设置').click()
  await home.getByLabel('外观').selectOption('dark')
  await until(() => app.evaluate(({ nativeTheme }) => nativeTheme.shouldUseDarkColors))
  await home.getByLabel('外观').selectOption('light')
  await home.getByLabel('关闭', { exact: true }).click()
  const editor = await next(
    () =>
      home.evaluate(async () => {
        const canvas = document.createElement('canvas')
        canvas.width = 1000
        canvas.height = 580
        const ctx = canvas.getContext('2d')
        ctx.fillStyle = '#f1f7ff'
        ctx.fillRect(0, 0, 1000, 580)
        ctx.fillStyle = '#202d49'
        ctx.font = 'bold 56px Arial'
        ctx.fillText('OneShot 2026', 48, 90)
        const img = new Image()
        img.src = 'lake.svg'
        await img.decode()
        ctx.drawImage(img, 0, 175, 1000, 253)
        ctx.font = '42px Arial'
        ctx.fillText('Capture the moment', 45, 521)
        const blob = await new Promise((r) => canvas.toBlob(r))
        await window.shot.edit(new Uint8Array(await blob.arrayBuffer()))
      }),
    '.toolrow',
  )
  const rect = await editor.locator('.source').boundingBox()
  const { x, y, width, height } = rect
  const key = (k) => editor.keyboard.press(k)
  console.log('Image editor', rect)
  await key('o')
  const result = editor.locator('.result')
  await result.waitFor({ timeout: 18000 })
  assert.match(await result.inputValue(), /2026/)
  await editor.getByText('返回标注').click()
  console.log('Native OCR passed')
  const figure = async (k, a, b, c, d) => {
    await key(k)
    await drag(editor, x + a * width, y + b * height, x + c * width, y + d * height)
  }
  assert.equal(await editor.locator('.stage > canvas').count(), 0)
  await figure('r', 0.03, 0.04, 0.47, 0.2)
  await editor.evaluate(() => {
    const ctx = document.querySelector('.stage > canvas').getContext('2d')
    const clear = ctx.clearRect.bind(ctx)
    window.committedRedraws = 0
    ctx.clearRect = (...args) => {
      window.committedRedraws++
      clear(...args)
    }
  })
  await figure('a', 0.49, 0.24, 0.72, 0.4)
  await editor.waitForSelector('.toolrow')
  assert.equal(
    await editor.evaluate(() => window.committedRedraws),
    1,
    'Only redraw the existing marks on commit',
  )
  await figure('e', 0.81, 0.36, 0.93, 0.52)
  await figure('m', 0.05, 0.84, 0.25, 0.9)
  await figure('p', 0.2, 0.62, 0.31, 0.49)
  await figure('h', 0.27, 0.88, 0.41, 0.88)
  await key('n')
  await editor.mouse.click(x + width * 0.5, y + height * 0.6)
  await key('t')
  await editor.mouse.click(x + width * 0.57, y + height * 0.16)
  await editor.locator('.add-text').fill('山顶')
  await key('Enter')
  await editor.waitForSelector('.add-text', { state: 'detached' })
  await key('Control+z')
  assert.equal(await editor.getByTitle(/^重做/).isEnabled(), true)
  await key('Control+Shift+z')
  assert.equal(await editor.getByTitle(/^重做/).isEnabled(), false)
  await editor.screenshot({ path: '.test-data/editor.png', scale: 'css' })
  await closing(editor, () => key('Control+s'))
  const buffer = readFileSync(filename)
  assert.equal(buffer.readUInt32BE(16), 1000)
  assert.equal(buffer.readUInt32BE(20), 580)
  const count = await app.evaluate(({ nativeImage }, file) => {
    const bytes = nativeImage.createFromPath(file).toBitmap()
    let n = 0
    for (let i = 0; i < bytes.length; i += 4) if (bytes[i + 2] > 240 && bytes[i + 1] < 100) n++
    return n
  }, filename)
  assert.ok(count > 1000, 'saved PNG must contain the red annotations')
  const card = home.locator('.shot').first()
  await card.waitFor()
  console.log('Annotations, undo, redo, save and history passed')
  await home.screenshot({ path: '.test-data/gallery.png', scale: 'css' })
  const copyEditor = await next(() => home.locator('.thumb').first().click(), '.toolrow')
  const before = await copyEditor.locator('.selection').boundingBox()
  const handle = await copyEditor.locator('.handle.nw').boundingBox()
  await drag(
    copyEditor,
    handle.x + 5,
    handle.y + 5,
    before.x + before.width / 4,
    before.y + before.height / 4,
  )
  const dims = (await copyEditor.locator('.measure').textContent()).split(' × ').map(Number)
  assert.ok(Math.abs(dims[0] - 750) < 2 && Math.abs(dims[1] - 435) < 2)
  await closing(copyEditor, () => copyEditor.keyboard.press('Enter'))
  const size = await app.evaluate(async ({ nativeImage }) => {
    const blob = await globalThis.testItems[0].getType('image/png')
    return nativeImage.createFromBuffer(Buffer.from(await blob.arrayBuffer())).getSize()
  })
  assert.deepEqual([size.width, size.height], dims)
  const pin = await next(() => home.getByText('剪贴板贴图').click(), '.pin')
  assert.equal(
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w.isAlwaysOnTop())),
    true,
  )
  const old = await pin.evaluate(() => innerWidth)
  await pin.mouse.move(40, 40)
  await pin.mouse.wheel(0, 128)
  await until(() => pin.evaluate((old) => innerWidth < old, old))
  await closing(pin, () => pin.mouse.dblclick(35, 35))
  console.log('Copy dimensions, pin and zoom passed')
  await home.getByText('清空记录').click()
  await home.locator('dialog .danger').click()
  await home.waitForSelector('.empty')
  const state = await home.evaluate(() => window.shot.state())
  assert.equal(state.items.length, 0)
  await home.getByText('延时截图').click()
  const hud = await next(() => home.getByText('10 秒后截图').click(), '.countdown')
  await closing(hud, () => hud.getByText('取消').click())
  await until(() =>
    app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((win) => win.isVisible())),
  )
  await app.evaluate(({ desktopCapturer, nativeImage, systemPreferences }, file) => {
    systemPreferences.getMediaAccessStatus = () => 'granted'
    desktopCapturer.getSources = async () => [
      {
        id: 'window:100:0',
        name: 'Test window',
        thumbnail: nativeImage.createFromPath(file),
      },
    ]
  }, filename)
  const picker = await next(() => home.getByText('窗口截图').click(), '.choice')
  const selected = await next(() => closing(picker, () => picker.locator('.choice').click()), '.measure')
  assert.equal(await selected.locator('.measure').textContent(), '1000 × 580')
  await closing(selected, () => selected.keyboard.press('Escape'))
  await until(() =>
    app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((win) => win.isVisible())),
  )
  console.log('Countdown cancellation and window picker with a fixture passed')
  assert.deepEqual(errors, [])
  console.log('Smoke test passed')
} finally {
  await shutdown()
  rmSync(filename, { force: true })
}
