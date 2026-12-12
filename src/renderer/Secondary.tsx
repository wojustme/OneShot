import { useEffect, useState } from 'react'
import { Timer, X, Copy, Check, TextQuote } from 'lucide-react'
import type { Init } from '../shared/model'
import { api, close } from './common'

export function PinView({ page }: { page: Extract<Init, { kind: 'pin' }> }) {
  const textPin = 'text' in page
  const [rounded, setRounded] = useState(textPin)
  const [copied, check] = useState(false)
  async function copyAll() {
    await api.pin('copy')
    check(true)
    window.setTimeout(() => check(false), 1200)
  }
  useEffect(
    () =>
      api.listen((s) => {
        if (s.kind === 'round') setRounded(s.rounded)
      }),
    [],
  )
  useEffect(() => {
    function key(e: KeyboardEvent) {
      const cmd = e.metaKey || e.ctrlKey
      if (e.key.startsWith('Arrow')) {
        e.preventDefault()
        const n = e.shiftKey ? 10 : 1
        void api.nudgePin(
          e.key === 'ArrowLeft' ? -n : e.key === 'ArrowRight' ? n : 0,
          e.key === 'ArrowUp' ? -n : e.key === 'ArrowDown' ? n : 0,
        )
      }
      if (!cmd && e.code === 'KeyG') void api.pin('round')
      if (e.key === 'Escape') void api.pin('close')
      if (e.key === ' ' && !textPin) void api.pin('edit')
      if (e.code === 'KeyC' && cmd && (!textPin || !window.getSelection()?.toString())) {
        e.preventDefault()
        void copyAll()
      }
      if (e.code === 'KeyS' && cmd) void api.pin('save')
      if (e.code === 'Digit0' && cmd) void api.pin('reset')
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  return (
    <div
      className={rounded ? 'pin rounded' : 'pin'}
      onWheel={(e) => !textPin && api.zoom(Math.max(-160, Math.min(160, e.deltaY)))}
      onContextMenu={(e) => {
        e.preventDefault()
        void api.pin('menu')
      }}
      onDoubleClick={() => !textPin && api.pin('close')}
    >
      {textPin ? (
        <div className="text-pin">
          <header>
            <TextQuote />
            文字贴图
            <button title="复制全部文字" className="icon" onClick={copyAll}>
              {copied ? <Check /> : <Copy />}
            </button>
          </header>
          <article>{page.text}</article>
        </div>
      ) : (
        <img
          src={page.source}
          alt="置顶贴图"
          draggable={false}
          onPointerDown={(e) => {
            if (e.button === 0) {
              e.currentTarget.setPointerCapture(e.pointerId)
              void api.movePin('start')
            }
          }}
          onPointerMove={(e) => {
            if (e.buttons === 1) void api.movePin('move')
          }}
          onLostPointerCapture={() => api.movePin('end')}
        />
      )}
      <button className="icon" aria-label="关闭贴图" onClick={() => api.pin('close')}>
        <X />
      </button>
    </div>
  )
}

export function Countdown({ deadline }: { deadline: number }) {
  const remaining = () => Math.max(1, Math.ceil((deadline - Date.now()) / 1000))
  const [seconds, set] = useState(remaining)
  useEffect(() => {
    const id = setInterval(() => set(remaining()), 100)
    return () => clearInterval(id)
  }, [deadline])
  return (
    <div className="session countdown">
      <Timer />
      <strong>{seconds} 秒后截图</strong>
      <button onClick={close}>取消</button>
    </div>
  )
}
