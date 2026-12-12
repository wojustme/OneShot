import { overlap, type Lines } from '../shared/stitch'
import { api, encode } from './common'

function sample(image: ImageBitmap): Lines {
  const canvas = document.createElement('canvas')
  const width = (canvas.width = 80),
    height = (canvas.height = image.height)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const margin = Math.floor(image.width * 0.025)
  ctx.drawImage(image, margin, 0, image.width - margin * 2, height, 0, 0, width, height)
  const rgba = ctx.getImageData(0, 0, width, height).data
  const data = new Uint8ClampedArray(width * height)
  for (let i = 0; i < data.length; i++) data[i] = (rgba[i * 4] + rgba[i * 4 + 1] * 2 + rgba[i * 4 + 2]) / 4
  return { width, height, data }
}

export class Scroll {
  private frames: { image: ImageBitmap; lines: Lines }[] = []
  get count() {
    return this.frames.length
  }
  get height() {
    return this.frames.reduce((n, f) => n + f.image.height, 0)
  }
  undo() {
    if (this.count > 1) this.frames.pop()!.image.close()
  }
  async add(first?: Uint8Array<ArrayBuffer>) {
    if (this.count >= 40) throw Error('已到拼接上限，请先完成这张截图')
    const png = first ?? (await api.nextFrame())
    const image = await createImageBitmap(new Blob([png], { type: 'image/png' }))
    try {
      const last = this.frames.at(-1)
      if (last && image.width !== last.image.width) throw Error('画面大小变化，请重新开始')
      const lines = sample(image)
      const skip = last ? overlap(last.lines, lines) : 0
      const height = this.height + image.height - skip
      if (height > 30000 || height * image.width > 64e6) throw Error('已到拼接上限，请先完成这张截图')
      // Keep complete row signatures for undo, but only the new pixels from this screen.
      const strip = skip ? await createImageBitmap(image, 0, skip, image.width, image.height - skip) : image
      this.frames.push({ image: strip, lines })
    } finally {
      if (this.frames.at(-1)?.image !== image) image.close()
    }
  }
  async finish() {
    const canvas = document.createElement('canvas')
    canvas.width = this.frames[0].image.width
    canvas.height = this.height
    const ctx = canvas.getContext('2d')!
    let y = 0
    for (const { image } of this.frames) {
      ctx.drawImage(image, 0, y)
      y += image.height
    }
    await api.edit(await encode(canvas))
  }
}
