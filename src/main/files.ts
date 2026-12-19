import { app, dialog, nativeImage, type BrowserWindow, type NativeImage } from 'electron'
import { mac } from './capture'
import { decode, type Picture } from './image'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
// The native bitmap uses premultiplied BGRA on macOS and Windows. JPEG cannot
// represent alpha, so composite translucent corners and shadows over white.
function jpeg(image: NativeImage) {
  const pixels = image.toBitmap()
  const { width, height } = image.getSize()
  for (let i = 3; i < pixels.length; i += 4) {
    const white = 255 - pixels[i]
    if (!white) continue
    pixels[i - 3] = Math.min(255, pixels[i - 3] + white)
    pixels[i - 2] = Math.min(255, pixels[i - 2] + white)
    pixels[i - 1] = Math.min(255, pixels[i - 1] + white)
    pixels[i] = 255
  }
  return nativeImage.createFromBitmap(pixels, { width, height }).toJPEG(95)
}
export async function destination(win: BrowserWindow, movie: boolean) {
  const now = new Date()
  const stamp = [
    now.getFullYear(),
    now.getMonth() + 1,
    now.getDate(),
    now.getHours(),
    now.getMinutes(),
    now.getSeconds(),
  ]
    .map((n) => String(n).padStart(2, '0'))
    .join('-')
  if (mac) app.focus({ steal: true })
  const result = await dialog.showSaveDialog(win, {
    title: movie ? '保存录屏' : '保存图片',
    defaultPath: join(
      app.getPath(movie ? 'videos' : 'pictures'),
      'OneShot-' + stamp + (movie ? '.webm' : '.png'),
    ),
    filters: movie
      ? [{ name: 'WebM', extensions: ['webm'] }]
      : [
          { name: 'PNG', extensions: ['png'] },
          { name: 'JPEG', extensions: ['jpg', 'jpeg'] },
        ],
  })
  return result.canceled ? undefined : result.filePath
}

export async function save(win: BrowserWindow, file: Picture) {
  const path = await destination(win, false)
  if (!path) return false
  const data = /\.jpe?g$/i.test(path) ? jpeg(decode(file.png)) : file.png
  await writeFile(path, data)
  return true
}
