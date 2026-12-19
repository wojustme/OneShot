import assert from 'node:assert/strict'
import { access, readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { actions } from './actions.mjs'
import { verifyDropdowns } from './dropdowns.mjs'
import { launch } from './launch.mjs'
import { verifyLogin } from './login.mjs'
import { verifyShortcuts } from './shortcuts.mjs'

const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
assert.ok(process.argv[2], 'Pass the executable from the installed app')
const { app, home, shutdown } = await launch(resolve(process.argv[2]))
const { next, errors, closing } = actions(app)
try {
  await home.waitForSelector('.capture')
  assert.equal(await app.evaluate(({ app }) => app.isPackaged), true)
  assert.equal(await home.evaluate(async () => (await window.shot.state()).version), version)
  const resources = await app.evaluate(() => process.resourcesPath)
  await access(join(resources, process.platform === 'darwin' ? 'ocr-mac' : 'ocr.ps1'))
  if (process.platform === 'darwin') {
    assert.equal(await app.evaluate(({ app }) => app.dock?.isVisible()), false)
    assert.match(
      await readFile(join(resources, '..', 'Info.plist'), 'utf8'),
      /<key>LSUIElement<\/key>\s*<true\/>/,
    )
  }
  await verifyDropdowns(home)

  // Only exercise the native registration on disposable GitHub-hosted runners.
  if (process.env.GITHUB_ACTIONS === 'true' && process.env.RUNNER_ENVIRONMENT === 'github-hosted') {
    const login = (enabled) => home.evaluate((value) => window.shot.loginItem(value), enabled)
    assert.equal(await login(), 'disabled')
    try {
      const result = await login(true)
      assert.ok(result === 'enabled' || (process.platform === 'darwin' && result === 'approval'))
      assert.equal(await login(), result)
      console.log('Verified native login item', process.platform, result)
    } finally {
      assert.equal(await login(false), 'disabled')
      assert.equal(await login(), 'disabled')
    }
  }

  // Exercise both renderer windows and the preload bridge without capturing the runner's screen.
  const editor = await next(
    () =>
      home.evaluate(async () => {
        const image = new Image()
        image.src = 'lake.svg'
        await image.decode()
        const canvas = document.createElement('canvas')
        canvas.width = 640
        canvas.height = 360
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height)
        const blob = await new Promise((done) => canvas.toBlob(done))
        await window.shot.edit(new Uint8Array(await blob.arrayBuffer()))
      }),
    '.toolrow',
  )
  await editor.locator('.source').waitFor()
  await closing(editor, () => editor.keyboard.press('Escape'))

  // Use two solid color bands to catch BGRA swaps, vertical flips and empty screen responses.
  await app.evaluate(({ desktopCapturer, nativeImage, screen, systemPreferences }) => {
    const pixels = Buffer.alloc(320 * 180 * 4)
    pixels.fill(Buffer.from([10, 20, 30, 255]), 0, pixels.length / 2)
    pixels.fill(Buffer.from([50, 60, 70, 255]), pixels.length / 2)
    const image = nativeImage.createFromBitmap(pixels, { width: 320, height: 180 })
    if (process.platform === 'darwin') systemPreferences.getMediaAccessStatus = () => 'granted'
    desktopCapturer.getSources = async () =>
      screen.getAllDisplays().map((d) => ({
        id: 'screen:' + d.id + ':0',
        display_id: String(d.id),
        thumbnail: image,
      }))
  })
  const overlay = await next(() => home.evaluate(() => window.shot.start('full')), '.toolrow')
  const colors = await overlay.locator('.source').evaluate((image) => {
    const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
    ctx.canvas.width = 1
    ctx.canvas.height = 180
    ctx.drawImage(image, 0, 0)
    return [15, 160].map((y) => [...ctx.getImageData(0, y, 1, 1).data])
  })
  assert.deepEqual(colors, [
    [30, 20, 10, 255],
    [70, 60, 50, 255],
  ])
  await closing(overlay, () => overlay.keyboard.press('Escape'))
  assert.deepEqual(errors, [])
  console.log('Verified packaged OneShot', version, process.platform, process.arch)
} finally {
  await shutdown()
}
await verifyLogin(resolve(process.argv[2]))
await verifyShortcuts(resolve(process.argv[2]))
