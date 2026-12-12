import { overlap, type Lines } from '../shared/stitch'
import { api, encode } from './common'

function sample(image: HTMLImageElement): Lines {
  const canvas = document.createElement('canvas')
  const width = (canvas.width = 80),
    height = (canvas.height = image.naturalHeight)
  const ctx = canvas.getContext('2d')!
  const margin = Math.floor(image.naturalWidth * 0.025)
  ctx.drawImage(image, margin, 0, image.naturalWidth - margin * 2, height, 0, 0, width, height)
  const rgba = ctx.getImageData(0, 0, width, height).data
  const data = new Uint8ClampedArray(width * height)
  for (let i = 0; i < data.length; i++) data[i] = (rgba[i * 4] + rgba[i * 4 + 1] * 2 + rgba[i * 4 + 2]) / 4
  return { width, height, data }
}

export class Scroll {
  private frames: { image: HTMLImageElement; skip: number; lines: Lines }[] = []
  get count() {
    return this.frames.length
  }
  get height() {
    return this.frames.reduce((n, f) => n + f.image.naturalHeight - f.skip, 0)
  }
  undo() {
    if (this.count > 1) this.frames.pop()
  }
  async add(first?: string) {
    const image = new Image()
    image.src = first ?? (await api.nextFrame())
    await image.decode()
    const last = this.frames.at(-1)
    const lines = sample(image)
    const skip = last ? overlap(last.lines, lines) : 0
    const height = this.height + image.naturalHeight - skip
    if (height > 30000 || height * image.naturalWidth > 64e6 || this.count >= 40)
      throw Error('已到拼接上限，请先完成这张截图')
    this.frames.push({ image, lines, skip })
  }
  async finish() {
    const canvas = document.createElement('canvas')
    canvas.width = this.frames[0].image.naturalWidth
    canvas.height = this.height
    const ctx = canvas.getContext('2d')!
    let y = 0
    for (const { image, skip } of this.frames) {
      const h = image.naturalHeight - skip
      ctx.drawImage(image, 0, skip, canvas.width, h, 0, y, canvas.width, h)
      y += h
    }
    await api.edit(await encode(canvas))
  }
}
