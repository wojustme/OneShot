import type { Point, Rect } from './model'

export const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max))
export const right = (r: Rect) => r.x + r.width
export const bottom = (r: Rect) => r.y + r.height
export function box(a: Point, b: Point): Rect {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y),
  }
}
export function inside(p: Point, r: Rect) {
  return p.x >= r.x && p.x <= right(r) && p.y >= r.y && p.y <= bottom(r)
}
export function limit(p: Point, r: Rect): Point {
  return { x: clamp(p.x, r.x, right(r)), y: clamp(p.y, r.y, bottom(r)) }
}
export function move(r: Rect, dx: number, dy: number, area: Rect): Rect {
  return {
    ...r,
    x: clamp(r.x + dx, area.x, right(area) - r.width),
    y: clamp(r.y + dy, area.y, bottom(area) - r.height),
  }
}
export const handles = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const
export type Edge = (typeof handles)[number]
export function resize(r: Rect, edge: Edge, p: Point): Rect {
  return box(
    { x: edge.includes('w') ? p.x : r.x, y: edge.includes('n') ? p.y : r.y },
    { x: edge.includes('e') ? p.x : right(r), y: edge.includes('s') ? p.y : bottom(r) },
  )
}
// Both edges are rounded independently to keep adjacent crops touching at fractional DPI.
export function pixels(r: Rect, view: Rect, w: number, h: number): Rect {
  const px = (n: number) => clamp(Math.round(((n - view.x) * w) / view.width), 0, w)
  const py = (n: number) => clamp(Math.round(((n - view.y) * h) / view.height), 0, h)
  const x = px(r.x),
    y = py(r.y)
  return { x, y, width: px(right(r)) - x, height: py(bottom(r)) - y }
}
export function fit(width: number, height: number, area: Rect, scale = 1): Rect {
  const k = Math.min(scale, area.width / width, area.height / height)
  const w = Math.max(1, Math.round(width * k)),
    h = Math.max(1, Math.round(height * k))
  return {
    x: Math.round(area.x + (area.width - w) / 2),
    y: Math.round(area.y + (area.height - h) / 2),
    width: w,
    height: h,
  }
}

// Use a single scale for all windows to keep their relative size and order intact.
export function windowLayout(windows: Pick<Rect, 'width' | 'height'>[], vertical: boolean) {
  if (!windows.length || windows.some((w) => w.width < 1 || w.height < 1)) throw Error('窗口尺寸无效')
  const gap = 16
  const length =
    windows.reduce((sum, w) => sum + (vertical ? w.height : w.width), 0) + gap * (windows.length - 1)
  const breadth = Math.max(...windows.map((w) => (vertical ? w.width : w.height)))
  const scale = Math.min(1, 16384 / Math.max(length, breadth), Math.sqrt(36e6 / (length * breadth)))
  const total = Math.floor(length * scale),
    across = Math.floor(breadth * scale)
  let cursor = 0
  const frames = windows.map((w) => {
    const width = Math.max(1, Math.floor(w.width * scale)),
      height = Math.max(1, Math.floor(w.height * scale))
    const frame = {
      x: vertical ? Math.floor((across - width) / 2) : cursor,
      y: vertical ? cursor : Math.floor((across - height) / 2),
      width,
      height,
    }
    cursor += (vertical ? height : width) + Math.floor(gap * scale)
    return frame
  })
  return { width: vertical ? across : total, height: vertical ? total : across, frames }
}
