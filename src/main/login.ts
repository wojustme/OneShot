import type { App } from 'electron'
import type { LoginStatus } from '../shared/model'

type LoginApp = Pick<App, 'isPackaged' | 'getLoginItemSettings' | 'setLoginItemSettings'>

export const loginFlag = '--oneshot-login'
export const windowsAppId = 'app.oneshot.desktop'

export function launchedAtLogin(app: LoginApp, argv = process.argv, platform = process.platform) {
  if (argv.includes(loginFlag)) return true
  if (!app.isPackaged || platform !== 'darwin') return false
  try {
    return app.getLoginItemSettings().wasOpenedAtLogin
  } catch {
    // A failed system query must not prevent a normal launch.
    return false
  }
}

// Only an explicit switch change writes to the OS. Never register the Electron
// development binary or reapply a stale preference over a system setting.
export function loginItem(app: LoginApp, enabled?: boolean, platform = process.platform): LoginStatus {
  if (enabled !== undefined && typeof enabled !== 'boolean') throw Error('开机启动设置无效')
  if (!app.isPackaged || (platform !== 'darwin' && platform !== 'win32')) return 'unavailable'

  const windows = platform === 'win32'
  const options = windows ? { args: [loginFlag] } : {}
  if (enabled !== undefined) {
    app.setLoginItemSettings({ ...options, openAtLogin: enabled })
  }
  const item = app.getLoginItemSettings(options)
  if (!windows && item.status === 'requires-approval') return 'approval'
  // Windows keeps the registration when the user disables it in Task Manager.
  const active =
    item.openAtLogin &&
    (!windows ||
      item.launchItems.some(
        (entry) => entry.scope === 'user' && entry.name === windowsAppId && entry.enabled,
      ))
  if (enabled !== undefined && active !== enabled) throw Error('系统未应用开机启动设置')
  return active ? 'enabled' : 'disabled'
}
