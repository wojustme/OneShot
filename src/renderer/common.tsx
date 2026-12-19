import { useEffect, useRef, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'
import type { Bridge } from '../shared/model'

declare global {
  interface Window {
    shot: Bridge
  }
}
export const api = window.shot
export const mod = api.mac ? 'Command' : 'Control'
export const close = () => api.window('close')
export function errorText(error: unknown) {
  return (
    String(error instanceof Error ? error.message : error)
      .split('Error: ')
      .at(-1) || '操作失败，请重试'
  )
}
export function Keys({ value }: { value: string }) {
  const symbols: Record<string, string> = api.mac
    ? { Control: '⌃', Alt: '⌥', Command: '⌘', Shift: '⇧', Enter: '↵' }
    : { Control: 'Ctrl', Command: 'Win' }
  return (
    <span className="keys">
      {value.split('+').map((k) => (
        <kbd key={k}>{symbols[k] || k}</kbd>
      ))}
    </span>
  )
}
export function Modal({
  title,
  close,
  className,
  headerExtra,
  children,
}: {
  title: string
  close: () => void
  className?: string
  headerExtra?: ReactNode
  children: ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    dialog.current?.showModal()
    dialog.current?.querySelector<HTMLElement>('[data-initial-focus]')?.focus({ preventScroll: true })
  }, [])
  return (
    <dialog
      ref={dialog}
      className={className}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === dialog.current) close()
      }}
    >
      <div className="modal">
        <header className="modal-head">
          <h2>{title}</h2>
          {headerExtra}
          <button className="icon close-btn" aria-label="关闭" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}
export function useNotice() {
  const [message, set] = useState('')
  const timer = useRef<number>(0)
  const notice = (s: string) => {
    clearTimeout(timer.current)
    set(s)
    timer.current = window.setTimeout(() => set(''), 3000)
  }
  const run = async (fn: () => Promise<unknown>) => {
    try {
      await fn()
    } catch (e) {
      notice(errorText(e))
    }
  }
  return {
    notice,
    run,
    toast: message && (
      <div className="toast" role="status">
        {message}
      </div>
    ),
  }
}

export async function encode(canvas: HTMLCanvasElement) {
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(Error('图片过大，请缩小选区或减少拼接次数'))), 'image/png'),
  )
  return new Uint8Array(await blob.arrayBuffer())
}
