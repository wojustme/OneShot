import { box, pixels } from '../shared/geometry'
import type { Point, Rect } from '../shared/model'

export type Tool =
  'line' | 'spotlight' | 'rect' | 'ellipse' | 'arrow' | 'pen' | 'highlight' | 'step' | 'mosaic' | 'text'
export type Mark = {
  tool: Tool
  from: Point
  to: Point
  points?: Point[]
  text?: string
  number?: number
  color: string
  opacity: number
  width: number
}
export function scaled(canvas: HTMLCanvasElement, view: Rect) {
  const ctx = canvas.getContext('2d')!
  const sx = canvas.width / view.width,
    sy = canvas.height / view.height
  ctx.setTransform(sx, 0, 0, sy, -view.x * sx, -view.y * sy)
  return ctx
}
export function paint(ctx: CanvasRenderingContext2D, mark: Mark, source: HTMLImageElement, view: Rect) {
  const { from: a, to: b, width: w, color } = mark
  const r = box(a, b)
  const dx = b.x - a.x,
    dy = b.y - a.y
  ctx.save()
  ctx.globalAlpha = mark.tool === 'mosaic' ? 1 : mark.opacity
  ctx.strokeStyle = color
  ctx.fillStyle = color
  ctx.lineWidth = w
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.beginPath()
  switch (mark.tool) {
    case 'line':
      ctx.moveTo(a.x, a.y)
      ctx.lineTo(b.x, b.y)
      ctx.stroke()
      break
    case 'rect':
      ctx.strokeRect(r.x, r.y, r.width, r.height)
      break
    case 'ellipse':
      ctx.ellipse(r.x + r.width / 2, r.y + r.height / 2, r.width / 2, r.height / 2, 0, 0, Math.PI * 2)
      ctx.stroke()
      break
    case 'arrow': {
      const d = Math.hypot(dx, dy),
        head = Math.min(9 + w * 3, d * 0.55)
      ctx.translate(a.x, a.y)
      ctx.rotate(Math.atan2(dy, dx))
      ctx.moveTo(0, -w * 0.32)
      ctx.lineTo(d - head * 0.68, -w * 0.78)
      ctx.lineTo(d - head, -head * 0.43)
      ctx.lineTo(d, 0)
      ctx.lineTo(d - head, head * 0.43)
      ctx.lineTo(d - head * 0.68, w * 0.78)
      ctx.lineTo(0, w * 0.32)
      ctx.fill()
      break
    }
    case 'pen':
    case 'highlight': {
      if (mark.tool === 'highlight') {
        ctx.lineWidth = w * 5 + 5
        ctx.globalAlpha *= 0.38
      }
      ctx.moveTo(a.x, a.y)
      for (const p of mark.points ?? []) ctx.lineTo(p.x, p.y)
      ctx.lineTo(b.x + 0.01, b.y)
      ctx.stroke()
      break
    }
    case 'step': {
      ctx.arc(a.x, a.y, 10 + w, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = color === '#ffffff' ? '#222' : '#fff'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = 'bold ' + (12 + w) + 'px Arial'
      ctx.fillText(String(mark.number), a.x, a.y + 1)
      break
    }
    case 'text': {
      const size = 14 + w * 2
      ctx.font = '500 ' + size + 'px -apple-system, "Segoe UI", sans-serif'
      ctx.textBaseline = 'top'
      for (const [i, line] of (mark.text ?? '').split('\n').entries())
        ctx.fillText(line, a.x, a.y + size * (1.35 * i + 0.14))
      break
    }
    case 'mosaic': {
      const src = pixels(r, view, source.naturalWidth, source.naturalHeight)
      if (src.width < 1 || src.height < 1) break
      const tmp = document.createElement('canvas')
      tmp.width = Math.max(1, Math.round(r.width / (w * 2 + 4)))
      tmp.height = Math.max(1, Math.round(r.height / (w * 2 + 4)))
      const small = tmp.getContext('2d')!
      small.drawImage(source, src.x, src.y, src.width, src.height, 0, 0, tmp.width, tmp.height)
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(tmp, r.x, r.y, r.width, r.height)
      break
    }
  }
  ctx.restore()
}
// Intersect the outside of each spotlight so overlapping highlights stay clear.
export function paintLayer(
  ctx: CanvasRenderingContext2D,
  marks: Mark[],
  source: HTMLImageElement,
  view: Rect,
  selection: Rect,
) {
  const focus = marks.filter((m) => m.tool === 'spotlight')
  if (focus.length) {
    ctx.save()
    for (const m of focus) {
      const r = box(m.from, m.to)
      const outer = new Path2D()
      outer.rect(selection.x, selection.y, selection.width, selection.height)
      outer.roundRect(r.x, r.y, r.width, r.height, Math.min(7, r.width / 2, r.height / 2))
      ctx.clip(outer, 'evenodd')
    }
    ctx.fillStyle = 'rgba(8,15,32,.54)'
    ctx.fillRect(selection.x, selection.y, selection.width, selection.height)
    ctx.restore()
  }
  for (const m of marks) if (m.tool !== 'spotlight') paint(ctx, m, source, view)
}

export function renderSelection(source: HTMLImageElement, view: Rect, selection: Rect, marks: Mark[]) {
  const area = pixels(selection, view, source.naturalWidth, source.naturalHeight)
  if (area.width < 1 || area.height < 1) throw Error('选区太小，请扩大范围')
  const result = document.createElement('canvas')
  result.width = area.width
  result.height = area.height
  const ctx = result.getContext('2d')!
  ctx.drawImage(source, area.x, area.y, area.width, area.height, 0, 0, area.width, area.height)
  const sx = source.naturalWidth / view.width,
    sy = source.naturalHeight / view.height
  ctx.setTransform(sx, 0, 0, sy, -view.x * sx - area.x, -view.y * sy - area.y)
  paintLayer(ctx, marks, source, view, selection)
  return result
}
