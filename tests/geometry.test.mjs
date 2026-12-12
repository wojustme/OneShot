import { test } from 'node:test'
import assert from 'node:assert/strict'
import { box, fit, limit, move, pixels, resize, windowLayout } from '../src/shared/geometry.ts'
import { overlap } from '../src/shared/stitch.ts'

test('reverse, resize through anchor, clamp and move within an offset view', () => {
  const view = { x: 42, y: 110, width: 540, height: 360 }
  const rect = box({ x: 300, y: 260 }, { x: 100, y: 120 })
  assert.deepEqual(rect, { x: 100, y: 120, width: 200, height: 140 })
  assert.deepEqual(resize(rect, 'nw', { x: 350, y: 380 }), { x: 300, y: 260, width: 50, height: 120 })
  assert.deepEqual(resize(rect, 's', { x: 88, y: 240 }), { x: 100, y: 120, width: 200, height: 120 })
  assert.deepEqual(limit({ x: 6, y: 822 }, view), { x: 42, y: 470 })
  assert.deepEqual(move(rect, -400, 600, view), { x: 42, y: 330, width: 200, height: 140 })
})
test('Retina, fractional DPI and nonzero coordinates', () => {
  const view = { x: 180, y: 50, width: 720, height: 405 }
  assert.deepEqual(pixels({ x: 190, y: 102, width: 400, height: 80 }, view, 1440, 810), {
    x: 20,
    y: 104,
    width: 800,
    height: 160,
  })
  for (const factor of [1, 1.25, 1.5, 1.75, 2]) {
    const w = view.width * factor,
      h = Math.round(view.height * factor)
    for (let offset = 1; offset < 720; offset++) {
      const a = pixels({ ...view, width: offset }, view, w, h)
      const b = pixels({ ...view, x: view.x + offset, width: 720 - offset }, view, w, h)
      assert.equal(a.width, b.x)
      assert.equal(a.width + b.width, w)
    }
  }
  assert.deepEqual(fit(800, 400, view), { x: 180, y: 73, width: 720, height: 360 })
})
test('stitching matches at original pixels and rejects missing or ambiguous overlaps', () => {
  const width = 72,
    height = 800
  let seed = 42
  function sample() {
    seed = (seed * 16807) % 2147483647
    return seed % 255
  }
  const data = Uint8ClampedArray.from({ length: width * 2200 }, sample)
  const frame = (y) => ({ width, height, data: data.slice(width * y, width * (y + height)) })
  for (const offset of [2, 25, 173, 388, 570, 631])
    assert.equal(overlap(frame(0), frame(offset)), height - offset)
  assert.throws(() => overlap(frame(0), frame(0)), /未变化/)
  assert.throws(() => overlap(frame(0), frame(850)), /未匹配/)
  assert.throws(() => overlap(frame(0), { ...frame(30), height: 544 }), /画面大小/)
  for (let i = 0; i < data.length; i++) data[i] = Math.floor(i / width) % 35 < 5 ? 0 : 255
  assert.throws(() => overlap(frame(0), frame(52)), /太相似/)
})

test('window composites keep order, align different dimensions and fit the canvas budget', () => {
  const inputs = [
    { width: 960, height: 540 },
    { width: 400, height: 750 },
  ]
  assert.deepEqual(windowLayout(inputs, false), {
    width: 1376,
    height: 750,
    frames: [
      { x: 0, y: 105, width: 960, height: 540 },
      { x: 976, y: 0, width: 400, height: 750 },
    ],
  })
  assert.deepEqual(windowLayout(inputs, true), {
    width: 960,
    height: 1306,
    frames: [
      { x: 0, y: 0, width: 960, height: 540 },
      { x: 280, y: 556, width: 400, height: 750 },
    ],
  })
  for (const vertical of [true, false]) {
    const layout = windowLayout(Array(6).fill({ width: 7680, height: 4320 }), vertical)
    assert.ok(layout.width * layout.height <= 36e6)
    assert.ok(Math.max(layout.width, layout.height) <= 16384)
    for (const r of layout.frames)
      assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.width <= layout.width && r.y + r.height <= layout.height)
  }
})
