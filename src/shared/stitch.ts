// Each signature contains a downsampled line at every original y coordinate. Do not
// scale vertically: a one-pixel error here would leave seams through text.
export interface Lines {
  width: number
  height: number
  data: Uint8ClampedArray
}
export function overlap(a: Lines, b: Lines): number {
  if (a.width !== b.width || a.height !== b.height) throw Error('画面大小变化，请重新开始')
  const { height: h, width: w } = a
  const threshold = Math.max(12, Math.floor(h * 0.16))
  const lineDiff = (ia: number, ib: number) => {
    let sum = 0
    for (let x = 0; x < w; x++) sum += Math.abs(a.data[ia * w + x] - b.data[ib * w + x])
    return sum / w
  }
  function loss(shift: number, step: number) {
    let error = 0,
      total = 0
    for (let i = 0; i < h - shift; i += step) {
      error += Math.min(64, lineDiff(i + shift, i))
      total++
    }
    return error / total
  }
  if (loss(0, 1) < 0.28) throw Error('画面未变化，请向下滚动')
  const coarse = []
  for (let shift = 2; shift <= h - threshold; shift++) {
    const step = Math.max(1, Math.floor((h - shift) / 90))
    coarse.push({ shift, score: loss(shift, step) })
  }
  const candidates = coarse
    .sort((a, b) => a.score - b.score)
    .slice(0, 12)
    .map((c) => ({ shift: c.shift, score: loss(c.shift, 1) }))
    .sort((a, b) => a.score - b.score)
  const best = candidates[0]
  if (!best || best.score > 5) throw Error('未匹配到重叠内容，请向上回滚一些')
  if (candidates.some((c) => c.score <= best.score + 0.08 && Math.abs(c.shift - best.shift) > 2))
    throw Error('画面太相似，请调整滚动距离')
  return h - best.shift
}
