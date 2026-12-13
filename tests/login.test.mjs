import assert from 'node:assert/strict'
import { test } from 'node:test'
import { launchedAtLogin, loginFlag, loginItem, windowsAppId } from '../src/main/login.ts'

test('only a login launch starts in the background, even when auto-start is enabled', () => {
  const app = {
    isPackaged: true,
    getLoginItemSettings: () => ({ openAtLogin: true, wasOpenedAtLogin: false }),
  }
  assert.equal(launchedAtLogin(app, [], 'darwin'), false)
  assert.equal(launchedAtLogin(app, [], 'win32'), false)
  assert.equal(launchedAtLogin(app, [loginFlag], 'win32'), true)
  app.getLoginItemSettings = () => ({ wasOpenedAtLogin: true })
  assert.equal(launchedAtLogin(app, [], 'darwin'), true)
  app.getLoginItemSettings = () => {
    throw Error('unavailable')
  }
  assert.equal(launchedAtLogin(app, [], 'darwin'), false)
})

test('development and unsupported builds never change system login items', () => {
  assert.equal(loginItem({ isPackaged: false }, true, 'darwin'), 'unavailable')
  assert.equal(loginItem({ isPackaged: false }, true, 'win32'), 'unavailable')
  assert.equal(loginItem({ isPackaged: true }, true, 'linux'), 'unavailable')
  assert.throws(() => loginItem({ isPackaged: true }, 'true', 'win32'), /无效/)
})

test('macOS reports required approval and detects silent registration failures', () => {
  const writes = []
  let status = 'not-registered'
  const app = {
    isPackaged: true,
    setLoginItemSettings: (options) => writes.push(options),
    getLoginItemSettings: () => ({ status, openAtLogin: status === 'enabled' }),
  }
  assert.equal(loginItem(app, undefined, 'darwin'), 'disabled')
  assert.deepEqual(writes, [])
  assert.throws(() => loginItem(app, true, 'darwin'), /未应用/)
  status = 'requires-approval'
  assert.equal(loginItem(app, true, 'darwin'), 'approval')
  status = 'enabled'
  assert.equal(loginItem(app, undefined, 'darwin'), 'enabled')
  status = 'not-registered'
  assert.equal(loginItem(app, false, 'darwin'), 'disabled')
  assert.deepEqual(writes, [{ openAtLogin: true }, { openAtLogin: true }, { openAtLogin: false }])
})

test('Windows checks the matching user entry and respects changes in Task Manager', () => {
  let current
  const app = {
    isPackaged: true,
    setLoginItemSettings: ({ args, openAtLogin }) => {
      assert.deepEqual(args, [loginFlag])
      current = openAtLogin ? { name: windowsAppId, scope: 'user', enabled: true } : undefined
    },
    getLoginItemSettings: ({ args }) => {
      assert.deepEqual(args, [loginFlag])
      return {
        openAtLogin: !!current,
        launchItems: [{ name: windowsAppId, scope: 'machine', enabled: true }, current].filter(Boolean),
      }
    },
  }
  assert.equal(loginItem(app, true, 'win32'), 'enabled')
  current.enabled = false
  assert.equal(loginItem(app, undefined, 'win32'), 'disabled')
  assert.equal(current.enabled, false)
  assert.equal(loginItem(app, true, 'win32'), 'enabled')
  assert.equal(loginItem(app, false, 'win32'), 'disabled')
  assert.equal(current, undefined)
})
