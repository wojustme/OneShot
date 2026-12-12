// Opt-in desktop integration test. A temporary fixture covers the whole selected area.
import { launch } from './launch.mjs'
import { resolve } from 'node:path'
import { readFileSync, rmSync } from 'node:fs'
import assert from 'node:assert/strict'
const { app, home, shutdown } = await launch(process.argv[2])
const file = resolve('.test-data/fixture.webm')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
async function control(title, selector) {
  const event = app.waitForEvent('window', {
    predicate: (page) => page.url().startsWith('file:'),
    timeout: 6000,
  })
  await home.evaluate(() => window.shot.start('area'))
  await event
  await sleep(700)
  const screens = app.windows().filter((w) => w.url().startsWith('file:') && w !== home)
  let primary
  for (const win of screens) {
    if (await win.evaluate(() => screenX === 0 && screenY === 0)) primary = win
  }
  assert.ok(primary, 'primary overlay')
  await primary.waitForSelector('.source')
  await primary.mouse.move(210, 200)
  await primary.mouse.down()
  await primary.mouse.move(610, 500, { steps: 6 })
  await primary.mouse.up()
  await primary.waitForSelector('.toolrow')
  const next = app.waitForEvent('window', { timeout: 8000 })
  await primary
    .getByTitle(title)
    .click()
    .catch((e) => {
      if (!/closed/.test(e.message)) throw e
    })
  const panel = await next
  await panel.waitForSelector(selector, { timeout: 5000 })
  return panel
}
try {
  await home.waitForSelector('.capture')
  const allowed = await app.evaluate(
    ({ systemPreferences }) =>
      process.platform !== 'darwin' || systemPreferences.getMediaAccessStatus('screen') === 'granted',
  )
  if (!allowed) throw Error('Screen recording permission is required for this test')
  const win = app.waitForEvent('window')
  await app.evaluate(async ({ BrowserWindow, dialog }, path) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: path })
    const fixture = new BrowserWindow({
      x: 150,
      y: 136,
      width: 540,
      height: 470,
      frame: false,
      show: false,
      alwaysOnTop: true,
    })
    globalThis.fixture = fixture
    const html =
      '<body style="margin:0;overflow:hidden">' +
      Array.from(
        { length: 120 },
        (_, i) =>
          '<div style="height:39px;background:hsl(' +
          ((i * i * 11 + 40) % 360) +
          ' 70% ' +
          (40 + ((i * 37) % 45)) +
          '%);font:20px/39px Arial;padding-left:80px;color:#fff">OneShot ' +
          i +
          '</div>',
      ).join('') +
      '</body>'
    await fixture.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html))
    fixture.showInactive()
  }, file)
  const fixture = await win
  const scale = await fixture.evaluate(() => devicePixelRatio)
  const scroll = await control('滚动长截图', '.stitch')
  await scroll.waitForFunction(() => document.querySelector('strong')?.textContent.startsWith('1 '), null, {
    timeout: 5500,
  })
  console.log('Initial height', await scroll.locator('strong').textContent())
  await fixture.evaluate(() => window.scrollTo(0, 161))
  await sleep(230)
  await scroll.getByText('接一屏', { exact: true }).click()
  await scroll.waitForFunction(() => !document.querySelector('.stitch .primary').disabled, null, {
    timeout: 5500,
  })
  console.log('After scroll', await scroll.locator('.stitch').innerText())
  assert.equal(await scroll.locator('strong').innerText(), '2 屏 · ' + 461 * scale + ' px')
  await scroll.getByTitle('撤销上一屏').click()
  assert.equal(await scroll.locator('strong').innerText(), '1 屏 · ' + 300 * scale + ' px')
  await scroll.getByText('接一屏', { exact: true }).click()
  await scroll.waitForFunction(() => !document.querySelector('.stitch .primary').disabled)
  assert.equal(await scroll.locator('strong').innerText(), '2 屏 · ' + 461 * scale + ' px')
  const editorEvent = app.waitForEvent('window', { timeout: 5500 })
  await scroll
    .getByText('完成')
    .click()
    .catch((e) => {
      if (!/closed/.test(e.message)) throw e
    })
  const editor = await editorEvent
  await editor.waitForSelector('.measure', { timeout: 5500 })
  assert.equal(await editor.locator('.measure').textContent(), 400 * scale + ' × ' + 461 * scale)
  // Away from the text, the last 20 rows of our first frame contain just two flat color bands.
  const colors = await editor.evaluate((scale) => {
    const ctx = document.createElement('canvas').getContext('2d')
    ctx.canvas.width = 1
    ctx.canvas.height = 20 * scale
    ctx.drawImage(
      document.querySelector('.source'),
      256 * scale,
      280 * scale,
      1,
      20 * scale,
      0,
      0,
      1,
      20 * scale,
    )
    const data = ctx.getImageData(0, 0, 1, 20 * scale)
    return new Set(new Uint32Array(data.data.buffer)).size
  }, scale)
  assert.ok(colors <= 3, 'Unexpected shadow in first frame: ' + colors + ' colors')
  await editor.keyboard.press('Escape').catch((e) => {
    if (!/closed/.test(e.message)) throw e
  })
  await sleep(200)
  const recorder = await control('区域录屏', '.movie')
  await recorder.getByText('开始录制').click()
  try {
    await recorder.getByText('停止').waitFor({ timeout: 7800 })
  } catch (e) {
    console.error('Recording state', await recorder.locator('.movie').innerText())
    throw e
  }
  await sleep(300)
  await fixture.evaluate(() => window.scrollTo({ top: 408, behavior: 'smooth' }))
  await sleep(1550)
  await recorder.getByText('停止').click()
  await recorder.getByText('保存视频').waitFor({ timeout: 6500 })
  await recorder
    .getByText('保存视频')
    .click()
    .catch((e) => {
      if (!/closed/.test(e.message)) throw e
    })
  await sleep(250)
  const data = readFileSync(file)
  assert.equal(data.readUInt32BE(0), 0x1a45dfa3)
  assert.ok(data.length > 1500)
  // Decode the WebM and check actual changes in the fixture's color bands.
  const frames = await home.evaluate(async (bytes) => {
    const video = document.createElement('video')
    video.muted = true
    video.src = URL.createObjectURL(
      new Blob([Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0))], { type: 'video/webm' }),
    )
    const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
    const colors = new Set()
    const sample = () => {
      ctx.drawImage(video, 0, 0, 16, 16)
      colors.add(
        [...ctx.getImageData(13, 7, 1, 1).data]
          .slice(0, 3)
          .map((n) => n >> 4)
          .join(','),
      )
      video.requestVideoFrameCallback(sample)
    }
    video.requestVideoFrameCallback(sample)
    try {
      await video.play()
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(Error('Video playback timeout')), 6000)
        video.onended = () => {
          clearTimeout(timer)
          resolve()
        }
      })
      return { width: video.videoWidth, height: video.videoHeight, distinct: colors.size }
    } finally {
      URL.revokeObjectURL(video.src)
    }
  }, data.toString('base64'))
  console.log('WebM bytes', data.length, frames)
  assert.ok(frames.distinct > 1, 'The recording should include the scroll')
  console.log('Scrolling and recording passed')
} finally {
  await shutdown()
  rmSync(file, { force: true })
}
