import { launch } from './launch.mjs'
const { app, home, shutdown } = await launch(process.argv[2])
try {
  await home.waitForSelector('.home')
  console.log(await home.evaluate(() => window.shot.state()).then((s) => [s.version, s.conflicts]))
  console.log(
    await app.evaluate(({ app, systemPreferences, screen }) => [
      app.getPath('userData'),
      systemPreferences.getMediaAccessStatus('screen'),
      screen.getAllDisplays().map((d) => [d.bounds, d.scaleFactor]),
    ]),
  )
  await home.screenshot({ path: '.test-data/home.png', scale: 'css' })
  await home.getByLabel('偏好设置').click()
  await home.screenshot({ path: '.test-data/settings.png', scale: 'css' })
} finally {
  await shutdown()
}
