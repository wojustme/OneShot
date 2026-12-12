import { useEffect, useState } from 'react'
import { Columns2, Layers, LoaderCircle, Rows2, X } from 'lucide-react'
import type { Init } from '../shared/model'
import { api, close, encode, useNotice } from './common'
import { windowLayout } from '../shared/geometry'

async function compose(images: Uint8Array<ArrayBuffer>[], vertical: boolean) {
  const sources = await Promise.all(
    images.map((png) => createImageBitmap(new Blob([png], { type: 'image/png' }))),
  )
  const layout = windowLayout(sources, vertical)
  const out = document.createElement('canvas')
  out.width = layout.width
  out.height = layout.height
  const ctx = out.getContext('2d')!
  ctx.fillStyle = '#eff2f7'
  ctx.fillRect(0, 0, out.width, out.height)
  ctx.imageSmoothingQuality = 'high'
  layout.frames.forEach((r, i) => ctx.drawImage(sources[i], r.x, r.y, r.width, r.height))
  for (const image of sources) image.close()
  return encode(out)
}

export function Picker({ page }: { page: Extract<Init, { kind: 'picker' }> }) {
  const { toast, notice, run } = useNotice()
  const [busy, setBusy] = useState(false)
  const [multi, setMulti] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const [vertical, stack] = useState(false)
  function choose(ids: string[]) {
    if (busy || !ids.length) return
    setBusy(true)
    void run(async () => {
      const images = await api.choose(ids)
      if (images.length) await api.edit(await compose(images, vertical))
    }).finally(() => setBusy(false))
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') void close()
      if (e.key === 'Enter' && selected.length) {
        e.preventDefault()
        choose(selected)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  function toggle(id: string, shift: boolean) {
    if (!multi && !shift) return choose([id])
    setMulti(true)
    if (selected.includes(id)) setSelected(selected.filter((n) => n !== id))
    else if (selected.length === 6) notice('单次最多可选 6 个窗口')
    else setSelected([...selected, id])
  }
  return (
    <section className="window-sheet">
      <header>
        <div>
          <h2>窗口截图</h2>
          <p>{multi ? '按点选顺序合成，可再次点击取消选择' : '单击截取一个窗口，按住 Shift 多选'}</p>
        </div>
        <button
          className={'multi-button ' + (multi ? 'on' : '')}
          onClick={() => {
            setMulti(!multi)
            setSelected([])
          }}
          disabled={busy}
        >
          {multi ? <X /> : <Layers />}
          {multi ? '取消多选' : '多选合图'}
        </button>
      </header>
      <div className="picker">
        {page.choices.map((item) => {
          const index = selected.indexOf(item.id)
          return (
            <button
              className="choice"
              key={item.id}
              title={item.title}
              aria-pressed={index >= 0}
              disabled={busy}
              onClick={(e) => toggle(item.id, e.shiftKey)}
            >
              <img alt="" src={item.url} />
              <div>{item.title}</div>
              {multi && <span>{index >= 0 && index + 1}</span>}
            </button>
          )
        })}
      </div>
      {multi && (
        <footer>
          <span>已选 {selected.length} / 6</span>
          <div className="layout-switch">
            <button aria-pressed={!vertical} onClick={() => stack(false)}>
              <Columns2 />
              横排
            </button>
            <button aria-pressed={vertical} onClick={() => stack(true)}>
              <Rows2 />
              竖排
            </button>
          </div>
          <button disabled={busy || !selected.length} className="primary" onClick={() => choose(selected)}>
            截取并标注
          </button>
        </footer>
      )}
      {busy && (
        <span className="busy">
          <LoaderCircle />
          正在截取窗口…
        </span>
      )}
      {toast}
    </section>
  )
}
