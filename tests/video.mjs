// Exercise saving a large recording without screen access or modifying the user's files.
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { launch } from './launch.mjs'
import { actions } from './actions.mjs'

const { app, home, shutdown } = await launch(process.argv[2])
const { next, closing } = actions(app)
try {
  await home.waitForSelector('.capture')
  const path = await app.evaluate(
    ({ app, dialog, desktopCapturer, nativeImage, systemPreferences, screen }) => {
      const target = app.getPath('userData') + '/sample.webm'
      let cancelled = false
      dialog.showSaveDialog = async () => {
        if (!cancelled) {
          cancelled = true
          return { canceled: true }
        }
        return { canceled: false, filePath: target }
      }
      const image = nativeImage.createFromBitmap(Buffer.alloc(800 * 400 * 4, 255), {
        width: 800,
        height: 400,
      })
      systemPreferences.getMediaAccessStatus = () => 'granted'
      desktopCapturer.getSources = async () =>
        screen
          .getAllDisplays()
          .map((d) => ({ id: 'screen:' + d.id + ':0', display_id: String(d.id), thumbnail: image }))
      return target
    },
  )
  const overlay = await next(() => home.evaluate(() => window.shot.start('full')), '.toolrow')
  const panel = await next(
    () =>
      closing(overlay, () =>
        overlay.evaluate(() => window.shot.session('record', { x: 40, y: 40, width: 400, height: 250 })),
      ),
    '.movie',
  )
  await panel.evaluate(() => {
    navigator.mediaDevices.getDisplayMedia = async () => {
      const c = document.createElement('canvas')
      c.width = 800
      c.height = 400
      const stream = c.captureStream(24)
      setTimeout(() => c.getContext('2d').fillRect(0, 0, 800, 400), 20)
      return stream
    }
    const original = CanvasRenderingContext2D.prototype.drawImage
    window.paints = 0
    CanvasRenderingContext2D.prototype.drawImage = function (...args) {
      if (args[0] instanceof HTMLVideoElement) window.paints++
      return original.apply(this, args)
    }
    // A non-aligned final chunk catches truncation and offset mistakes.
    window.MediaRecorder = class {
      state = 'inactive'
      start() {
        this.state = 'recording'
      }
      stop() {
        this.state = 'inactive'
        const block = new Uint8Array(1024 * 1024)
        for (let i = 0; i < 64; i++) {
          block.fill(i)
          this.ondataavailable({ data: new Blob([block]) })
        }
        this.ondataavailable({ data: new Blob(['OneShot']) })
        this.onstop()
      }
    }
  })
  await panel.getByText('开始录制').click()
  await panel.getByText('停止').waitFor()
  await new Promise((resolve) => setTimeout(resolve, 1250))
  await panel.getByText('停止').click()
  const save = panel.getByText('保存视频')
  await save.waitFor()
  console.log('Static source canvas draws', await panel.evaluate(() => window.paints))
  await app.evaluate(({ app }) => {
    const sample = () =>
      app
        .getAppMetrics()
        .filter((p) => ['Browser', 'Tab'].includes(p.type))
        .reduce((n, p) => n + p.memory.workingSetSize, 0)
    globalThis.base = sample()
    globalThis.peak = globalThis.base
    globalThis.sampleTimer = setInterval(() => {
      globalThis.peak = Math.max(sample(), globalThis.peak)
    }, 10)
  })
  await save.click()
  await save.waitFor()
  assert.equal(existsSync(path), false)
  await closing(panel, () => save.click())
  console.log(
    'Peak sampled main + renderer working set increase during cancel + save (MiB)',
    await app.evaluate(() => {
      clearInterval(globalThis.sampleTimer)
      return Math.round((globalThis.peak - globalThis.base) / 1024)
    }),
  )
  const data = readFileSync(path)
  const size = 1024 * 1024
  assert.equal(data.length, 64 * size + 7)
  for (let i = 0; i < 64; i++)
    assert.ok(data.subarray(i * size, (i + 1) * size).equals(Buffer.alloc(size, i)))
  assert.equal(data.toString('utf8', 64 * size), 'OneShot')
  console.log('Cancel, retry and all output bytes passed')
} finally {
  await shutdown()
}
