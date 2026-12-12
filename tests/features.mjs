import { launch } from './launch.mjs'
import { actions } from './actions.mjs'
import { resolve } from 'node:path'
import { rmSync } from 'node:fs'
import assert from 'node:assert/strict'

const { app, home, shutdown } = await launch(process.argv[2])
const { next, closing, drag, until, errors } = actions(app)
const output = resolve('.test-data/frame-output.png')
const source = resolve('.test-data/feature-source.png')
const escape = (page) => closing(page, () => page.keyboard.press('Escape'))
const card = home.locator('.thumb').first()
try {
  await home.waitForSelector('.home')
  await home.screenshot({ path: source, scale: 'css' })
  await app.evaluate(
    (
      { nativeImage, desktopCapturer, clipboard, dialog, systemPreferences, ClipboardItem, screen },
      { source, output },
    ) => {
      const image = nativeImage.createFromPath(source)
      const small = image.resize({ width: 433, height: 314 })
      systemPreferences.getMediaAccessStatus = () => 'granted'
      desktopCapturer.getSources = async ({ types }) =>
        types.includes('window')
          ? [image, small].map((thumbnail, index) => ({
              thumbnail,
              name: 'OneShot ' + (index + 1),
              id: 'window:' + index + ':0',
            }))
          : screen.getAllDisplays().map((d) => ({
              id: 'screen:' + d.id + ':0',
              display_id: String(d.id),
              thumbnail: image.resize({ width: d.size.width, height: d.size.height }),
            }))
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: output })
      globalThis.items = [
        new ClipboardItem({ 'image/png': new Blob([Uint8Array.from(image.toPNG())], { type: 'image/png' }) }),
      ]
      clipboard.read = async () => globalThis.items
      clipboard.write = async (items) => {
        globalThis.items = items
      }
      clipboard.writeText = async (text) => {
        globalThis.items = [new ClipboardItem({ 'text/plain': text })]
        globalThis.text = text
      }
    },
    { source, output },
  )
  await home.getByLabel('偏好设置').click()
  await home.getByLabel('保存截图时同时复制图片').click()
  await until(() => home.evaluate(async () => (await window.shot.state()).prefs.saveCopy))
  await home.getByLabel('关闭', { exact: true }).click()
  const edit = await next(() => home.evaluate(() => window.shot.paste(false)), '.toolrow')
  await edit.keyboard.press('b')
  await edit.waitForSelector('dialog .studio-preview canvas')
  const modal = edit.locator('dialog')
  const shutter = async () => modal.screenshot({ path: '.test-data/studio.png', scale: 'css' })
  await shutter()
  await modal.getByLabel('透明', { exact: true }).click()
  await modal.getByLabel('圆角', { exact: true }).fill('25')
  await modal.getByLabel('边距', { exact: true }).fill('60')
  assert.match(await modal.locator('footer').innerText(), /986 × 748/)
  await closing(edit, () => modal.getByText('保存', { exact: true }).click())
  const result = await app.evaluate(async ({ nativeImage }, path) => {
    const image = nativeImage.createFromPath(path)
    const bytes = image.toBitmap()
    const alpha = (x, y) => bytes[(y * image.getSize().width + x) * 4 + 3]
    const clipboard = await globalThis.items[0].getType('image/png')
    const pasted = nativeImage.createFromBuffer(Buffer.from(await clipboard.arrayBuffer()))
    return {
      size: image.getSize(),
      clear: alpha(0, 0),
      corner: alpha(61, 61),
      inside: alpha(180, 180),
      shadow: alpha(450, 694),
      equal: pasted.toBitmap().equals(bytes),
    }
  }, output)
  assert.deepEqual(result.size, { width: 986, height: 748 })
  assert.ok(
    result.clear < 3 &&
      result.corner < 150 &&
      result.inside === 255 &&
      result.shadow > 10 &&
      result.shadow < 200 &&
      result.equal,
    JSON.stringify(result),
  )
  console.log('Frame preview, transparent export and simultaneous copy', result)
  await card.waitFor()
  await app.evaluate(({ dialog }, file) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: file })
  }, output + '.jpg')
  await home.evaluate(async () => window.shot.history((await window.shot.state()).items[0].id, 'save'))
  const corner = await app.evaluate(
    ({ nativeImage }, file) => [...nativeImage.createFromPath(file).toBitmap().subarray(0, 4)],
    output + '.jpg',
  )
  assert.ok(corner.length === 4 && corner.every((v) => v >= 250), 'JPEG transparency flattens onto white')
  console.log('JPEG matte passed')
  const pin = await next(() => home.getByText('剪贴板贴图').click(), '.pin')
  await pin.keyboard.press('g')
  await pin.waitForSelector('.pin.rounded')
  const from = await pin.evaluate(() => screenX)
  await pin.keyboard.press('Shift+ArrowRight')
  await until(() => pin.evaluate(() => screenX).then((x) => x === from + 10))
  const ocr = await next(() => card.click(), '.toolrow')
  await ocr.keyboard.press('o')
  await ocr.locator('.result').waitFor({ timeout: 20000 })
  const text = '参考笔记\nOneShot · 设计评审\n1. 检查窗口边距\n2. 校对导出尺寸'
  await ocr.locator('.result').fill(text)
  const clip = await next(
    () => closing(ocr, () => ocr.locator('dialog').getByText('文字贴图').click()),
    '.text-pin',
  )
  assert.equal(await clip.locator('article').textContent(), text)
  await clip.screenshot({ path: '.test-data/text-pin.png', scale: 'css' })
  await clip.getByTitle('复制全部文字').click()
  await until(() => app.evaluate(() => globalThis.text).then((v) => v === text))
  const fromPaste = await next(() => home.getByText('剪贴板贴图').click(), '.text-pin')
  assert.equal(await fromPaste.locator('article').textContent(), text)
  const status = () =>
    app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()
        .filter((w) => w.isAlwaysOnTop())
        .map((w) => [w.id, w.isVisible(), w.getBounds()])
        .sort((a, b) => a[0] - b[0]),
    )
  const before = await status()
  assert.equal(before.length, 3)
  await home.getByLabel('隐藏全部贴图').click()
  assert.ok((await status()).every(([, visible]) => !visible))
  await home.getByLabel('显示全部贴图').click()
  assert.deepEqual(await status(), before)
  for (const w of [clip, fromPaste, pin]) await escape(w)
  console.log('OCR text, clipboard text, pin rounding, nudge, hide and restore passed')
  const picker = await next(() => home.getByText('窗口截图').click(), '.choice')
  await picker
    .locator('.choice')
    .nth(1)
    .click({ modifiers: ['Shift'] })
  await picker.locator('.choice').first().click()
  await picker.getByText('竖排').click()
  await picker.screenshot({ path: '.test-data/picker.png', scale: 'css' })
  const combined = await next(() => closing(picker, () => picker.getByText('截取并标注').click()), '.measure')
  assert.equal(await combined.locator('.measure').textContent(), '866 × 958')
  const b = await combined.locator('.selection').boundingBox()
  await combined.keyboard.press('l')
  await combined.getByLabel('标注不透明度').fill('55')
  await combined.keyboard.down('Shift')
  await drag(combined, b.x + 25, b.y + 60, b.x + 140, b.y + 65)
  await combined.keyboard.up('Shift')
  await combined.keyboard.press('f')
  await drag(combined, b.x + 20, b.y + 20, b.x + 160, b.y + 160)
  await drag(combined, b.x + 120, b.y + 20, b.x + 260, b.y + 160)
  const alphas = await combined.evaluate(({ x, y }) => {
    const canvas = document.querySelector('.stage canvas')
    function sample(u, v) {
      return canvas.getContext('2d').getImageData(u * devicePixelRatio, v * devicePixelRatio, 1, 1).data[3]
    }
    return [sample(45, 60), sample(45, 66), sample(130, 120), sample(20, 200)]
  }, b)
  assert.ok(
    Math.abs(alphas[0] - 140) <= 2 && alphas[1] === 0 && alphas[2] === 0 && Math.abs(alphas[3] - 138) <= 2,
    String(alphas),
  )
  await escape(combined)
  console.log('Multi-window composition, snap, opacity and overlapping spotlights passed')
  async function screens() {
    const count = await app.evaluate(({ screen }) => screen.getAllDisplays().length)
    await home.evaluate(() => window.shot.start('area'))
    await until(() => app.windows().length === count + 1)
    const targets = app.windows().filter((w) => w !== home)
    for (const w of targets) await w.waitForSelector('.guide')
    return targets
  }
  const first = (await screens())[0]
  const pixels = await first.evaluate(async () => {
    const image = document.querySelector('.source')
    await image.decode()
    const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
    const { naturalWidth: width, naturalHeight: height } = image
    const points = [
      [0, 0],
      [width >> 1, height >> 2],
      [width - 1, height - 1],
    ]
    const colors = points.map(([x, y]) => {
      ctx.drawImage(image, x, y, 1, 1, 0, 0, 1, 1)
      return [...ctx.getImageData(0, 0, 1, 1).data]
    })
    return { width, height, points, colors }
  })
  const expected = await app.evaluate(
    ({ nativeImage }, { source, width, height, points }) => {
      const bytes = nativeImage.createFromPath(source).resize({ width, height }).toBitmap()
      return points.map(([x, y]) => {
        const i = (y * width + x) * 4
        return [bytes[i + 2], bytes[i + 1], bytes[i], bytes[i + 3]]
      })
    },
    { source, ...pixels },
  )
  assert.deepEqual(pixels.colors, expected, 'Screen row order and RGBA channels')
  await drag(first, 104, 160, 436, 402)
  const origin = await first.evaluate(() => [screenX, screenY])
  await closing(first, () => first.keyboard.press('Enter'))
  await until(() => app.windows().length === 1)
  const repeat = await screens()
  const trigger = repeat.at(-1)
  await trigger.keyboard.press('d').catch((e) => {
    if (!/closed/.test(e.message)) throw e
  })
  await until(() => app.windows().length === 2)
  const target = app.windows().find((w) => w !== home)
  await target.waitForSelector('.selection')
  assert.deepEqual(await target.evaluate(() => [screenX, screenY]), origin)
  assert.deepEqual(await target.locator('.selection').boundingBox(), {
    x: 104,
    y: 160,
    width: 332,
    height: 242,
  })
  await escape(target)
  const color = (await screens())[0]
  await color.mouse.move(135, 203)
  await color.waitForFunction(() => document.querySelector('.rgb')?.innerText.includes('rgb('))
  const sample = await color.locator('.rgb').evaluate((n) => n.firstChild.textContent)
  await closing(color, () => color.keyboard.press('Shift+c'))
  assert.equal(await app.evaluate(() => globalThis.text), sample)
  assert.deepEqual(errors, [])
  console.log('Last region and RGB sampling passed')
} finally {
  await shutdown()
  rmSync(output, { force: true })
  rmSync(source, { force: true })
  rmSync(output + '.jpg', { force: true })
}
