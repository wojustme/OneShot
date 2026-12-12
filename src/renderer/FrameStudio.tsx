import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Check, Copy, Download, Pin, RotateCcw } from 'lucide-react'
import { api, encode, errorText, Modal } from './common'
import type { Output, Rect } from '../shared/model'
import { clamp } from '../shared/geometry'
import './studio.css'

const swatches = [
  { name: '透明', colors: [] },
  { name: '白色', colors: ['#ffffff'] },
  { name: '雾蓝', colors: ['#dff7ff', '#a6caff', '#9878ed'] },
  { name: '青岚', colors: ['#86efdb', '#87d2e8', '#4586d7'] },
  { name: '暮光', colors: ['#ffdaa4', '#ff9ca2', '#b48aef'] },
  { name: '午夜', colors: ['#293f71', '#263454', '#111931'] },
]
interface Style {
  background: number
  padding: number
  radius: number
  shadow: number
}
function initial(canvas: HTMLCanvasElement): Style {
  const short = Math.min(canvas.width, canvas.height)
  return {
    background: 2,
    padding: clamp(Math.round(short * 0.09), 16, 120),
    radius: Math.min(Math.floor(short / 2), clamp(Math.round(short * 0.026), 4, 36)),
    shadow: 34,
  }
}

// The small live preview and full-size export use the same geometry, including shadow blur in device pixels.
export function decorate(out: HTMLCanvasElement, base: HTMLCanvasElement, style: Style, preview: boolean) {
  const { padding, background, radius, shadow } = style
  const width = base.width + 2 * padding,
    height = base.height + 2 * padding
  const scale = preview ? Math.min(1, 1440 / width, 960 / height) : 1
  out.width = Math.max(1, Math.round(width * scale))
  out.height = Math.max(1, Math.round(height * scale))
  const ctx = out.getContext('2d')!
  ctx.scale(out.width / width, out.height / height)
  const { colors } = swatches[background]
  if (colors.length) {
    const bg = ctx.createLinearGradient(0, 0, width, height)
    colors.forEach((c, i) => bg.addColorStop(i / Math.max(1, colors.length - 1), c))
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, width, height)
  }
  const clip = new Path2D()
  clip.roundRect(padding, padding, base.width, base.height, Math.min(radius, base.height / 2, base.width / 2))
  if (padding && shadow) {
    ctx.save()
    const outside = new Path2D(clip)
    outside.rect(0, 0, width, height)
    ctx.clip(outside, 'evenodd')
    ctx.fillStyle = '#1b2542'
    ctx.shadowColor = 'rgba(14,22,50,' + shadow / 100 + ')'
    ctx.shadowBlur = padding * 0.63 * scale
    ctx.shadowOffsetY = padding * 0.27 * scale
    ctx.fill(clip)
    ctx.restore()
  }
  ctx.clip(clip)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(base, padding, padding)
}

export function FrameStudio({
  base,
  selection,
  leave,
}: {
  base: HTMLCanvasElement
  selection: Rect
  leave: () => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [style, update] = useState(() => initial(base))
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const width = base.width + 2 * style.padding,
    height = base.height + 2 * style.padding
  useLayoutEffect(() => {
    decorate(canvas.current!, base, style, true)
  }, [base, style])
  async function finish(action: Output) {
    if (pending) return
    setPending(true)
    setError('')
    try {
      const result = document.createElement('canvas')
      decorate(result, base, style, false)
      const png = await encode(result)
      await api.finish({ action, png, bounds: selection, inset: style.padding })
    } catch (e) {
      setError(errorText(e))
    } finally {
      setPending(false)
    }
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault()
        void finish('copy')
      }
      if (!e.metaKey && !e.ctrlKey) return
      const action = ({ KeyC: 'copy', KeyT: 'pin', KeyS: 'save' } as const)[
        e.code as 'KeyC' | 'KeyT' | 'KeyS'
      ]
      if (action) {
        e.preventDefault()
        void finish(action)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  function slider(key: 'padding' | 'radius' | 'shadow', label: string, max: number) {
    return (
      <label className="studio-slider">
        <span>
          {label}
          <output>
            {style[key]}
            {key === 'shadow' ? '%' : ' px'}
          </output>
        </span>
        <input
          type="range"
          aria-label={label}
          min="0"
          max={max}
          value={style[key]}
          disabled={key === 'shadow' && style.padding === 0}
          onChange={(e) => update({ ...style, [key]: Number(e.target.value) })}
        />
      </label>
    )
  }
  return (
    <Modal
      title="美化截图"
      close={() => {
        if (!pending) leave()
      }}
    >
      <section className="frame-studio">
        <div className="studio-preview">
          <canvas ref={canvas} />
        </div>
        <aside>
          <div className="studio-title">
            背景
            <button title="恢复默认样式" onClick={() => update(initial(base))}>
              <RotateCcw />
              重置
            </button>
          </div>
          <div className="swatches">
            {swatches.map(({ name, colors }, i) => (
              <button
                key={name}
                className="swatch"
                aria-label={name}
                title={name}
                aria-pressed={style.background === i}
                onClick={() => update({ ...style, background: i })}
                style={{
                  background:
                    colors.length === 1
                      ? colors[0]
                      : colors.length
                        ? 'linear-gradient(135deg,' + colors.join(',') + ')'
                        : undefined,
                }}
              >
                {i === style.background && <Check />}
              </button>
            ))}
          </div>
          {slider(
            'padding',
            '边距',
            Math.max(100, Math.min(400, Math.round(Math.min(base.width, base.height) * 0.24))),
          )}
          {slider('radius', '圆角', Math.min(100, Math.floor(Math.min(base.width, base.height) / 2)))}
          {slider('shadow', '阴影强度', 100)}
        </aside>
      </section>
      {error && <p role="alert">{error}</p>}
      <footer>
        <span>
          {width} × {height} px
        </span>
        <button disabled={pending} onClick={() => finish('pin')}>
          <Pin />
          贴图
        </button>
        <button disabled={pending} onClick={() => finish('save')}>
          <Download />
          保存
        </button>
        <button data-initial-focus disabled={pending} className="primary" onClick={() => finish('copy')}>
          <Copy />
          复制图片
        </button>
      </footer>
    </Modal>
  )
}
