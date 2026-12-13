import { useEffect, useRef, useState } from 'react'
import { ArrowDownToLine, Check, GripVertical, LoaderCircle, Square, Undo2, X } from 'lucide-react'
import { videoChunkSize, type Init } from '../shared/model'
import { api, close, errorText } from './common'
import { Scroll } from './scroll'
import { record } from './record'

type Page = Extract<Init, { kind: 'session' }>
function useStop(stop: () => void) {
  useEffect(
    () =>
      api.listen((s) => {
        if (s.kind === 'stop') stop()
      }),
    [stop],
  )
}
export function Session({ page }: { page: Page }) {
  return (
    <div className="session">
      <GripVertical />
      {page.mode === 'scroll' ? <Stitch first={page.firstFrame} /> : <Movie page={page} />}
    </div>
  )
}
function Stitch({ first }: { first?: Uint8Array<ArrayBuffer> }) {
  const [scroll] = useState(() => new Scroll())
  const [busy, setBusy] = useState(false)
  const [message, set] = useState('')
  function act(job: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    job()
      .then(() => set('向下滚动，保留约 1/3 重叠，再点「接一屏」'))
      .catch((e) => set(errorText(e)))
      .finally(() => setBusy(false))
  }
  const done = () => {
    if (scroll.count) act(() => scroll.finish())
  }
  useEffect(() => {
    act(() => scroll.add(first))
  }, [first, scroll])
  useStop(done)
  return (
    <div className="stitch">
      <div>
        <strong>
          {scroll.count} 屏 · {scroll.height} px
        </strong>
        <button
          disabled={busy || scroll.count <= 1}
          title="撤销上一屏"
          className="icon"
          onClick={() => {
            scroll.undo()
            set('已撤销，可重新滚动画面')
          }}
        >
          <Undo2 />
        </button>
        <button disabled={busy} onClick={() => act(() => scroll.add())}>
          {busy ? <LoaderCircle className="spin" /> : <ArrowDownToLine />}
          {scroll.count ? '接一屏' : '截首屏'}
        </button>
        <button disabled={busy || !scroll.count} className="primary" onClick={done}>
          <Check />
          完成
        </button>
        <button className="icon" aria-label="取消长截图" onClick={close}>
          <X />
        </button>
      </div>
      <small>{message || '正在截取首屏…'}</small>
    </div>
  )
}
function Movie({ page }: { page: Page }) {
  const stop = useRef<() => void>(undefined)
  const [file, setFile] = useState<Blob>()
  const [message, set] = useState('')
  const [busy, wait] = useState(false)
  const [since, start] = useState(0)
  const [seconds, time] = useState(0)
  useEffect(() => {
    if (!since) return
    const id = setInterval(() => time(Math.floor((Date.now() - since) / 1000)), 500)
    return () => clearInterval(id)
  }, [since])
  function failed(e: unknown) {
    stop.current = undefined
    start(0)
    wait(false)
    set(errorText(e))
  }
  function finish(blob: Blob) {
    stop.current = undefined
    start(0)
    wait(false)
    setFile(blob)
  }
  async function begin() {
    set('')
    wait(true)
    try {
      stop.current = await record(page, finish, failed)
      time(0)
      start(Date.now())
      wait(false)
    } catch (e) {
      failed(e)
    }
  }
  function end() {
    if (since) {
      wait(true)
      stop.current?.()
    }
  }
  useStop(end)
  async function save() {
    if (!file || busy) return
    wait(true)
    set('')
    let opened = false
    try {
      opened = await api.saveVideo(file.size)
      if (!opened) return
      // Wait for the previous disk write before reading the next slice into JS memory.
      for (let i = 0; i < file.size; i += videoChunkSize) {
        const chunk = file.slice(i, i + videoChunkSize)
        await api.videoChunk(new Uint8Array(await chunk.arrayBuffer()))
      }
    } catch (e) {
      if (opened) await api.videoChunk(null).catch(() => {})
      failed(e)
    } finally {
      wait(false)
    }
  }
  const stopHint = page.captureShortcutActive
    ? '截图快捷键可停止'
    : api.mac
      ? '可从菜单栏停止'
      : '可从托盘停止'
  const label = since
    ? String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0')
    : file
      ? (file.size / 1024 / 1024).toFixed(1) + ' MB'
      : page.crop.width + ' × ' + page.crop.height
  return (
    <div className="movie">
      <div title={message}>
        <strong>{message ? '录屏失败' : label}</strong>
        <small>{message || (since ? '录制中 · 无声' : file ? 'WebM 视频' : stopHint)}</small>
      </div>
      <button
        disabled={busy}
        className={since ? 'danger' : 'primary'}
        onClick={since ? end : file ? save : begin}
      >
        {busy ? (
          <LoaderCircle className="spin" />
        ) : since ? (
          <>
            <Square />
            停止
          </>
        ) : file ? (
          '保存视频'
        ) : (
          '开始录制'
        )}
      </button>
      {!since && (
        <button className="icon" disabled={busy} aria-label="关闭录屏" onClick={close}>
          <X />
        </button>
      )}
    </div>
  )
}
