import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { loginFlag, windowsAppId } from '../src/main/login.ts'
import { actions } from './actions.mjs'
import { launch } from './launch.mjs'

export async function verifyLogin(executablePath) {
  const { app, home, shutdown } = await launch(executablePath, undefined, [loginFlag])
  const { until } = actions(app)
  const visible = () =>
    app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w.isVisible()))
  try {
    await home.waitForLoadState()
    const { conflicts, prefs } = await home.evaluate(() => window.shot.state())
    const profile = await app.evaluate(({ app }) => app.getPath('userData'))
    assert.equal(await visible(), false)
    if (process.platform === 'darwin')
      assert.equal(await app.evaluate(({ app }) => app.dock?.isVisible()), false)
    assert.equal(existsSync(join(profile, 'shots')), false, 'history must wait for the first show')
    if (!conflicts.includes(prefs.captureKey)) {
      assert.ok(
        await app.evaluate(({ globalShortcut }, key) => globalShortcut.isRegistered(key), prefs.captureKey),
      )
    }
    await app.evaluate(({ app }, flag) => app.emit('second-instance', {}, [flag]), loginFlag)
    assert.equal(await visible(), false)
    await app.evaluate(({ app }) => app.emit('second-instance', {}, []))
    await until(visible)
    await home.waitForSelector('.capture')
    if (process.platform === 'darwin')
      assert.equal(await app.evaluate(({ app }) => app.dock?.isVisible()), false)
    await until(() => existsSync(join(profile, 'shots')))
    if (!executablePath) assert.equal(await home.evaluate(() => window.shot.loginItem()), 'unavailable')

    // The temporary profile does not isolate OS login items. Mock both native
    // methods before clicking the switch, including when testing a packaged app.
    await app.evaluate(({ app }, name) => {
      let enabled = false
      app.getLoginItemSettings = () => ({
        openAtLogin: enabled,
        launchItems: enabled ? [{ scope: 'user', name, enabled }] : [],
      })
      app.setLoginItemSettings = (options) => {
        enabled = options.openAtLogin
      }
      if (!app.isPackaged) Object.defineProperty(app, 'isPackaged', { value: true })
    }, windowsAppId)
    const toggle = home.getByRole('switch', { name: '开机启动' })
    const checked = () => toggle.getAttribute('aria-checked')
    await home.getByLabel('偏好设置').click()
    await toggle.click()
    await until(async () => (await checked()) === 'true')
    await home.keyboard.press('Escape')
    await home.getByLabel('偏好设置').click()
    await until(async () => (await checked()) === 'true')
    await toggle.click()
    await until(async () => (await checked()) === 'false')
    await app.evaluate(({ app }) => app.setLoginItemSettings({ openAtLogin: true }))
    await home.evaluate(() => window.dispatchEvent(new Event('focus')))
    await until(async () => (await checked()) === 'true')
    console.log('Background login, shortcuts, deferred history, manual reopen and login toggle passed')
  } finally {
    await shutdown()
  }
}

if (import.meta.main) await verifyLogin(process.argv[2])
