import { _electron as electron } from 'playwright-core'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'

export async function launch(executablePath, profile, extraArgs = []) {
  mkdirSync('.test-data', { recursive: true })
  const folder = profile ?? mkdtempSync(resolve('.test-data/profile-'))
  const args = ['--user-data-dir=' + folder, ...(executablePath ? [] : ['.']), ...extraArgs]
  const app = await electron.launch({ executablePath, args, timeout: 20000 })
  app.process().stderr.on('data', (data) => {
    if (/Error|Exception/.test(data.toString())) console.error(data.toString().slice(0, 500))
  })
  app.on('window', (w) => w.on('pageerror', (e) => console.error(e)))
  const home = await app.firstWindow()
  home.setDefaultTimeout(7500)
  const shutdown = async () => {
    try {
      await app.close()
    } finally {
      if (!profile) rmSync(folder, { recursive: true, force: true })
    }
  }
  return { app, home, shutdown }
}
