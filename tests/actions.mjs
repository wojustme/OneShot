export function actions(app) {
  const errors = []
  app.on('window', (w) => {
    w.setDefaultTimeout(6000)
    w.on('pageerror', (error) => errors.push(error))
  })
  const until = async (fn) => {
    for (let i = 0; i < 80; i++) {
      if (await fn()) return
      await new Promise((r) => setTimeout(r, 60))
    }
    throw Error('Timed out: ' + fn)
  }
  async function next(fn, selector) {
    const event = app.waitForEvent('window', { timeout: 8500 })
    const [page] = await Promise.all([event, fn()])
    await page.waitForSelector(selector)
    return page
  }
  async function closing(page, fn) {
    try {
      await fn()
    } catch (e) {
      if (!/has been closed/.test(e.message)) throw e
    }
    await until(() => page.isClosed())
  }
  async function drag(page, x, y, u, v) {
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(u, v, { steps: 10 })
    await page.mouse.up()
  }

  return { errors, until, next, closing, drag }
}
