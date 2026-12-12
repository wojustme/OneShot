import assert from 'node:assert/strict'
import { access, readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { actions } from './actions.mjs'
import { launch } from './launch.mjs'

const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
assert.ok(process.argv[2], 'Pass the executable from the installed app')
const { app, home, shutdown } = await launch(resolve(process.argv[2]))
const { next, errors } = actions(app)
try {
  await home.waitForSelector('.capture')
  assert.equal(await app.evaluate(({ app }) => app.isPackaged), true)
  assert.equal(await home.evaluate(async () => (await window.shot.state()).version), version)
  const resources = await app.evaluate(() => process.resourcesPath)
  await access(join(resources, process.platform === 'darwin' ? 'ocr-mac' : 'ocr.ps1'))

  // Exercise both renderer windows and the preload bridge without capturing the runner's screen.
  const editor = await next(
    () =>
      home.evaluate(async () => {
        const image = new Image()
        image.src = 'lake.svg'
        await image.decode()
        const canvas = document.createElement('canvas')
        canvas.width = 640
        canvas.height = 360
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height)
        const blob = await new Promise((done) => canvas.toBlob(done))
        await window.shot.edit(new Uint8Array(await blob.arrayBuffer()))
      }),
    '.toolrow',
  )
  await editor.locator('.source').waitFor()
  assert.deepEqual(errors, [])
  console.log('Verified packaged OneShot', version, process.platform, process.arch)
} finally {
  await shutdown()
}
