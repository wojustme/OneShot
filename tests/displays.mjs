// Opt-in smoke test. Inspect only geometry and immediately discard the captured frames.
import assert from 'node:assert/strict'
import { launch } from './launch.mjs'
const { app, home, shutdown } = await launch(process.argv[2])
try {
  const displays = await app.evaluate(({ screen, systemPreferences }) => {
    if (process.platform === 'darwin' && systemPreferences.getMediaAccessStatus('screen') !== 'granted')
      return []
    return screen.getAllDisplays().map((d) => ({ bounds: d.bounds, scale: d.scaleFactor }))
  })
  if (!displays.length) console.log('No screen capture permission. Skipping live test.')
  else {
    console.log('Display bounds and scales', JSON.stringify(displays))
    await home.waitForSelector('.capture')
    await app.evaluate(({ app }) => {
      const usage = () => app.getAppMetrics().reduce((total, p) => total + p.memory.workingSetSize, 0)
      globalThis.initialMemory = usage()
      globalThis.peakMemory = globalThis.initialMemory
      globalThis.memoryTimer = setInterval(() => {
        globalThis.peakMemory = Math.max(globalThis.peakMemory, usage())
      }, 20)
    })
    const start = Date.now()
    await home.evaluate(() => window.shot.start('area'))
    console.log(
      'Capture time',
      Date.now() - start,
      'ms',
      await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => w.getBounds())),
    )
    for (let n = 0; n < 60 && app.windows().length <= displays.length; n++)
      await new Promise((r) => setTimeout(r, 100))
    const editors = app.windows().filter((w) => w !== home)
    if (!editors.length) console.log('Error', await home.locator('body').innerText())
    assert.equal(editors.length, displays.length)
    for (const win of editors) {
      await win.waitForSelector('.source', { timeout: 12000 })
      await win.locator('.source').evaluate((image) => image.decode())
      await win.waitForFunction(() => document.querySelector('.source').style.opacity !== '0')
      const bounds = await win.evaluate(() => [outerWidth, outerHeight, screenX, screenY])
      const [w, h] = await win.evaluate(() => [
        document.querySelector('.source').naturalWidth,
        document.querySelector('.source').naturalHeight,
      ])
      const display = displays.find((d) => d.bounds.x === bounds[2] && d.bounds.y === bounds[3])
      console.log('Overlay', bounds, 'capture', w, h, Date.now() - start + ' ms')
      assert.ok(display)
      assert.equal(bounds[0], display.bounds.width)
      assert.equal(bounds[1], display.bounds.height)
      assert.equal(w, Math.round(bounds[0] * display.scale))
      assert.equal(h, Math.round(bounds[1] * display.scale))
    }
    const increase = await app.evaluate(() => {
      clearInterval(globalThis.memoryTimer)
      return Math.round((globalThis.peakMemory - globalThis.initialMemory) / 1024)
    })
    console.log('Sampled peak working set increase (all app processes, MiB)', increase)
    const active = editors.at(-1)
    await active.mouse.move(110, 150)
    await active.mouse.down()
    await active.mouse.move(318, 320, { steps: 3 })
    await active.mouse.up()
    await active.waitForSelector('.toolrow', { timeout: 3500 })
    const actual = await active.locator('.measure').textContent()
    console.log('Selection', actual)
    const factor = await active.evaluate(() => devicePixelRatio)
    assert.equal(actual, 208 * factor + ' × ' + 170 * factor)
    assert.equal(app.windows().length, 2)
    await active.keyboard.press('Escape').catch((e) => {
      if (!active.isClosed()) throw e
    })
    await active.waitForEvent('close', { timeout: 1500 }).catch(() => {})
  }
} finally {
  await shutdown()
}
