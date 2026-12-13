import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { shortcutDefaults, shortcuts } from '../src/shared/model.ts'
import { actions } from './actions.mjs'
import { launch } from './launch.mjs'

export async function verifyShortcuts(executablePath) {
  mkdirSync('.test-data', { recursive: true })
  const profile = mkdtempSync(resolve('.test-data/shortcuts-'))
  // An existing profile with custom keys, written before the switches existed.
  const previous = {
    captureKey: 'Control+Alt+Shift+7',
    pinKey: 'Control+Alt+Shift+8',
    toggleKey: 'Control+Alt+Shift+9',
  }
  writeFileSync(join(profile, 'settings.json'), JSON.stringify(previous))

  async function run(restart) {
    const { app, home, shutdown } = await launch(executablePath, profile)
    const { until } = actions(app)
    const state = () => home.evaluate(() => window.shot.state())
    const switches = shortcuts.map(({ label }) => home.getByRole('switch', { name: label + '快捷键' }))
    const registered = async () => {
      const { prefs } = await state()
      return app.evaluate(
        ({ globalShortcut }, keys) => keys.map((key) => globalShortcut.isRegistered(key)),
        shortcuts.map(({ key }) => prefs[key]),
      )
    }
    const set = async (index, enabled) => {
      await switches[index].click()
      await until(async () => (await switches[index].getAttribute('aria-checked')) === String(enabled))
    }
    try {
      await home.waitForSelector('.capture')
      const { prefs } = await state()
      assert.deepEqual(
        shortcuts.map(({ enabled }) => prefs[enabled]),
        Array(3).fill(!restart),
      )
      assert.deepEqual(await registered(), Array(3).fill(!restart))
      await home.getByLabel('键盘快捷键').click()
      if (!restart) {
        assert.equal(prefs.captureKey, previous.captureKey)
        await set(0, false)
        assert.deepEqual(await registered(), [false, true, true])
        assert.equal(await home.locator('.capture .keys').count(), 0)
        await home.keyboard.press('Escape')
        await home.getByLabel('偏好设置').click()
        assert.equal(await switches[0].getAttribute('aria-checked'), 'false')
        // An inactive key can be edited without reactivating it.
        const editor = home.locator('.hotkey').first()
        await editor.click()
        await editor.press('Control+Shift+F8')
        await until(async () => (await state()).prefs.captureKey === 'Control+Shift+F8')
        await set(1, false)
        await set(2, false)
        assert.deepEqual(await registered(), [false, false, false])
        assert.deepEqual((await state()).conflicts, [])
        assert.equal(
          await home.getByText('剪贴板贴图', { exact: true }).first().getAttribute('title'),
          '贴出剪贴板中的图片或文字',
        )
        return
      }

      assert.equal(prefs.captureKey, 'Control+Shift+F8')
      await set(0, true)
      assert.deepEqual(await registered(), [true, false, false])
      await home.locator('.capture .keys').waitFor()
      await set(0, false)
      // A disabled binding can be reused, but cannot be enabled twice.
      await home.evaluate(() => window.shot.configure({ pinKey: 'Control+Shift+F8' }))
      await set(1, true)
      await switches[0].click()
      await home.getByText(/已启用的快捷键不能重复/).waitFor()
      assert.equal(await switches[0].getAttribute('aria-checked'), 'false')
      await home.getByText('恢复默认').click()
      await until(async () => (await switches[2].getAttribute('aria-checked')) === 'true')
      const restored = await state()
      for (const [key, value] of Object.entries(shortcutDefaults)) assert.equal(restored.prefs[key], value)
      assert.deepEqual(
        await registered(),
        shortcuts.map(({ key }) => !restored.conflicts.includes(restored.prefs[key])),
      )
    } finally {
      await shutdown()
    }
  }
  try {
    await run(false)
    await run(true)
    console.log('Shortcut migration, independent registration, persistence, reuse and reset passed')
  } finally {
    rmSync(profile, { recursive: true, force: true })
  }
}

if (import.meta.main) await verifyShortcuts(process.argv[2])
