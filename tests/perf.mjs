import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { Resvg } from '@resvg/resvg-js'
import { launch } from './launch.mjs'

// Fixed 4K input, real Electron windows, isolated profile and in-memory clipboard.
// Report timings rather than asserting absolute thresholds on different machines.
mkdirSync('.test-data', { recursive: true })
const profile = mkdtempSync(resolve('.test-data/perf-'))
const shots = resolve(profile, 'shots')
const output = resolve(profile, 'saved.png')
const source = resolve(profile, 'source.png')
const now = () => performance.now()
const elapsed = (start) => Math.round(now() - start)
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function startup() {
  const start = now()
  const { home, shutdown } = await launch(undefined, profile)
  try {
    await home.waitForSelector('.capture', { timeout: 30000 })
    const ready = elapsed(start)
    await home.waitForFunction(
      () => {
        const grid = document.querySelector('.grid')
        if (!grid || grid.querySelectorAll('.shot').length !== 30) return false
        const bottom = grid.getBoundingClientRect().bottom
        return [...grid.querySelectorAll('.thumb')].every(
          (button) =>
            button.getBoundingClientRect().top >= bottom || button.querySelector('img')?.naturalWidth > 0,
        )
      },
      null,
      { timeout: 30000 },
    )
    const visible = elapsed(start)
    const requested = await home.locator('.thumb img[src]').count()
    assert.ok(requested > 0 && requested < 30, 'Offscreen images should remain unloaded')
    assert.ok(
      await home.locator('.grid').evaluate((grid) => grid.scrollHeight > grid.clientHeight),
      'History should scroll',
    )
    // Scroll through all rows to cover lazy loading, including the last partial row.
    await home.evaluate(async () => {
      const grid = document.querySelector('.grid')
      for (let y = 0; y < grid.scrollHeight; y += grid.clientHeight) {
        grid.scrollTop = y
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      }
      grid.scrollTop = grid.scrollHeight
    })
    await home.waitForFunction(
      () => {
        const thumbs = document.querySelectorAll('.thumb img')
        return thumbs.length === 30 && [...thumbs].every((img) => img.naturalWidth > 0)
      },
      null,
      { timeout: 30000 },
    )
    console.log('30 images, ms', {
      home: ready,
      visible,
      loadedAtFirstView: requested,
      allAfterScroll: elapsed(start),
    })
  } finally {
    await shutdown()
  }
}

async function edits() {
  const { app, home, shutdown } = await launch(undefined, profile)
  try {
    await home.waitForSelector('.capture', { timeout: 30000 })
    await home.evaluate(() => window.shot.configure({ saveCopy: true }))
    await app.evaluate(
      (
        { nativeImage, dialog, clipboard, systemPreferences, desktopCapturer, screen },
        { source, output },
      ) => {
        const image = nativeImage.createFromPath(source)
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [source] })
        dialog.showSaveDialog = async () => ({ canceled: false, filePath: output })
        clipboard.write = async (items) => {
          globalThis.clip = await items[0].getType('image/png')
        }
        systemPreferences.getMediaAccessStatus = () => 'granted'
        desktopCapturer.getSources = async () =>
          screen
            .getAllDisplays()
            .map((d) => ({ id: 'screen:' + d.id + ':0', display_id: String(d.id), thumbnail: image }))
        let last = performance.now()
        globalThis.gap = 0
        setInterval(() => {
          const t = performance.now()
          globalThis.gap = Math.max(globalThis.gap, t - last)
          last = t
        }, 5).unref()
      },
      { source, output },
    )
    const stats = []
    for (let i = 0; i < 5; i++) {
      const open = async (fn) => {
        const win = app.waitForEvent('window', { timeout: 10000 })
        const t = now()
        await home.evaluate(fn)
        const w = await win
        await w.waitForSelector('.toolrow')
        return [w, elapsed(t)]
      }
      const close = async (w, key) => {
        const closed = w.waitForEvent('close', { timeout: 10000 })
        const t = now()
        await w.keyboard.press(key).catch((e) => {
          if (!/closed/i.test(e.message)) throw e
        })
        await closed
        return elapsed(t)
      }
      const [overlay, screen] = await open(() => window.shot.start('full'))
      await close(overlay, 'Escape')
      await delay(100)
      const [editor, open4K] = await open(() => window.shot.open())
      assert.equal(await editor.locator('.measure').innerText(), '3840 × 2160')
      await editor.keyboard.press('r')
      const box = await editor.locator('.source').boundingBox()
      await editor.mouse.move(box.x + 0.2 * box.width, box.y + 0.2 * box.height)
      await editor.mouse.down()
      await editor.mouse.move(box.x + 0.6 * box.width, box.y + 0.6 * box.height)
      await editor.mouse.up()
      await app.evaluate(() => {
        globalThis.gap = 0
      })
      const save4K = await close(editor, 'Control+s')
      await delay(150)
      const gap = await app.evaluate(() => Math.round(globalThis.gap))
      const size = await app.evaluate(() => globalThis.clip.size)
      assert.ok(size > 0 && readFileSync(output).length > 0)
      stats.push({ screen, open4K, save4K, gap })
    }
    console.table(stats)
    console.log(
      'Median ms',
      Object.fromEntries(
        Object.keys(stats[0]).map((k) => [k, stats.map((row) => row[k]).sort((a, b) => a - b)[2]]),
      ),
    )
  } finally {
    await shutdown()
  }
}

try {
  mkdirSync(shots)
  const svg = readFileSync('assets/lake.svg', 'utf8').replace(
    'viewBox="0 0 800 202"',
    'width="3840" height="2160" preserveAspectRatio="none" viewBox="0 0 800 202"',
  )
  const png = new Resvg(svg).render().asPng()
  writeFileSync(source, png)
  console.log('Fixture bytes', png.length)
  for (let i = 0; i < 30; i++)
    writeFileSync(resolve(shots, Date.now() - i * 1000 + '-' + randomUUID() + '.png'), png)
  await startup()
  await startup()
  await edits()
} finally {
  rmSync(profile, { recursive: true, force: true })
}
