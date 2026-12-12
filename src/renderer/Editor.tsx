import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { Copy, LoaderCircle, Pin } from 'lucide-react'
import type { Init, Point, Rect, Output, Mode } from '../shared/model'
import {
  box,
  bottom,
  clamp,
  fit,
  handles,
  inside,
  limit,
  move,
  pixels,
  resize,
  right,
  type Edge,
} from '../shared/geometry'
import { api, close, encode, Modal, useNotice } from './common'
import { FrameStudio } from './FrameStudio'
import { paintLayer, renderSelection, scaled, type Tool, type Mark } from './paint'
import { Toolbar, tools } from './Toolbar'
import './editor.css'

type Drag =
  | { kind: 'crop' }
  | { kind: 'move'; original: Rect }
  | { kind: 'resize'; edge: Edge; original: Rect }
  | { kind: 'draw'; mark: Mark }
type Page = Extract<Init, { kind: 'editor' }>
const sizeOfScreen = () => ({ x: 0, y: 0, width: innerWidth, height: innerHeight })
const screenStyle = (r: Rect) => ({ left: r.x, top: r.y, width: r.width, height: r.height })
function useStage(page: Page) {
  const image = useRef<HTMLImageElement>(null)
  const [view, setView] = useState<Rect | null>(null)
  const [selection, select] = useState<Rect | null>(null)
  const load = () => {
    const { naturalWidth: w, naturalHeight: h } = image.current!
    const rect = page.screen
      ? sizeOfScreen()
      : fit(w, h, { x: 28, y: 44, width: innerWidth - 56, height: innerHeight - 158 }, 4)
    setView(rect)
    if (page.selectAll) select(rect)
  }
  return { image, view, selection, select, load }
}

// Unchanged marks stay on their own canvas while a new stroke is being drawn.
function AnnotationLayer({
  image,
  view,
  selection,
  marks,
  draft,
}: {
  image: RefObject<HTMLImageElement | null>
  view: Rect
  selection: Rect
  marks: Mark[]
  draft?: Mark
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    if (!canvas.current || !image.current) return
    const ctx = scaled(canvas.current, view)
    ctx.clearRect(view.x, view.y, view.width, view.height)
    ctx.save()
    ctx.beginPath()
    ctx.rect(selection.x, selection.y, selection.width, selection.height)
    ctx.clip()
    paintLayer(ctx, draft ? [...marks, draft] : marks, image.current, view, selection)
    ctx.restore()
  }, [image, marks, draft, selection, view])
  return (
    <canvas
      ref={canvas}
      style={screenStyle(view)}
      width={Math.round(view.width * devicePixelRatio)}
      height={Math.round(view.height * devicePixelRatio)}
    />
  )
}

const emptyLayer: Mark[] = []

export function Editor({ page }: { page: Page }) {
  const { image, view, selection, select, load } = useStage(page)
  const { notice, toast, run } = useNotice()
  const loupe = useRef<HTMLCanvasElement>(null)
  const drag = useRef<(Drag & { start: Point }) | null>(null)
  const [cursor, setCursor] = useState<Point | null>(null)
  const [hex, setHex] = useState('')
  const [tool, pick] = useState<Tool | null>(null)
  const [color, setColor] = useState('#ff4242')
  const [size, setSize] = useState(4)
  const [opacity, setOpacity] = useState(1)
  const [studio, setStudio] = useState<HTMLCanvasElement>()
  const rgb = hex ? 'rgb(' + [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ') + ')' : ''
  useEffect(
    () =>
      api.listen((s) => {
        if (s.kind === 'recall') {
          void api.claim()
          select(s.bounds)
          setCursor(null)
          hide(false)
        }
      }),
    [select],
  )
  function styleImage() {
    if (!view || !selection) return
    void run(async () => setStudio(renderSelection(image.current!, view, selection, marks)))
  }

  const [marks, setMarks] = useState<Mark[]>([])
  const [draft, setDraft] = useState<Mark>()
  const [redoStack, setRedo] = useState<Mark[]>([])
  const [typing, type] = useState<Mark>()
  const [hidden, hide] = useState(false)
  const [busy, setBusy] = useState('')
  const [recognized, recognize] = useState<string | null>(null)
  const editing = useRef<HTMLTextAreaElement>(null)

  function choose(t: Tool | null) {
    if (t === 'highlight') setColor('#ffcf24')
    else if (tool === 'highlight') setColor('#ff4242')
    pick(t)
  }
  function add(mark: Mark) {
    setMarks((list) => [...list, mark])
    setRedo([])
  }
  function commitText() {
    const value = editing.current?.value.trimEnd()
    if (typing && value) add({ ...typing, text: value })
    type(undefined)
  }
  function undo() {
    if (!marks.length) return
    setRedo([...redoStack, marks.at(-1)!])
    setMarks(marks.slice(0, -1))
  }
  function redo() {
    if (!redoStack.length) return
    setMarks([...marks, redoStack.at(-1)!])
    setRedo(redoStack.slice(0, -1))
  }
  // All spotlights share a single mask so their intersections stay transparent.
  const spotlight = draft?.tool === 'spotlight' ? draft : undefined

  const showLoupe =
    page.magnifier && cursor && view && (!selection || ['crop', 'resize'].includes(drag.current?.kind ?? ''))
  useLayoutEffect(() => {
    if (!showLoupe || !cursor || !view || !loupe.current) return
    const ctx = loupe.current.getContext('2d', { willReadFrequently: true })!
    const img = image.current!
    const sx = Math.floor(((cursor.x - view.x) * img.naturalWidth) / view.width)
    const sy = Math.floor(((cursor.y - view.y) * img.naturalHeight) / view.height)
    ctx.fillStyle = '#20242f'
    ctx.fillRect(0, 0, 17, 13)
    ctx.drawImage(img, sx - 8, sy - 6, 17, 13, 0, 0, 17, 13)
    setHex(
      '#' +
        [...ctx.getImageData(8, 6, 1, 1).data]
          .slice(0, 3)
          .map((c) => c.toString(16).padStart(2, '0'))
          .join('')
          .toUpperCase(),
    )
  }, [cursor, view, showLoupe])

  function down(e: ReactPointerEvent<HTMLDivElement>) {
    if (!view || busy || e.button !== 0 || drag.current) return
    if (typing) {
      e.preventDefault()
      commitText()
      return
    }
    const p = limit({ x: e.clientX, y: e.clientY }, view)
    const edge = (e.target as HTMLElement).dataset.edge as Edge | undefined
    if (!inside({ x: e.clientX, y: e.clientY }, view) && !edge) return
    const target = e.currentTarget
    target.setPointerCapture(e.pointerId)
    if (selection && edge) drag.current = { kind: 'resize', start: p, edge, original: selection }
    else if (selection && inside(p, selection)) {
      if (tool) {
        const mark: Mark = { from: p, to: p, tool, color, opacity, width: size }
        if (tool === 'text') {
          e.preventDefault()
          type(mark)
          return
        }
        if (tool === 'step') {
          add({ ...mark, number: marks.filter((m) => m.tool === 'step').length + 1 })
          return
        }
        if (tool === 'pen' || tool === 'highlight') mark.points = [p]
        drag.current = { kind: 'draw', start: p, mark }
        setDraft(mark)
      } else drag.current = { kind: 'move', start: p, original: selection }
    } else {
      if (page.screen && !selection) void api.claim()
      drag.current = { kind: 'crop', start: p }
      select(box(p, p))
      setMarks([])
      setRedo([])
      choose(null)
      hide(false)
    }
    setCursor(p)
  }
  function update(e: ReactPointerEvent<HTMLDivElement>, end = false) {
    if (!view) return
    const d = drag.current
    const p = limit({ x: e.clientX, y: e.clientY }, view)
    if (end) drag.current = null
    if (end || (page.magnifier && (!selection || d?.kind === 'crop' || d?.kind === 'resize'))) setCursor(p)
    if (!d) return
    switch (d.kind) {
      case 'crop': {
        const r = box(d.start, p)
        select(end && (r.width < 2 || r.height < 2) ? view : r)
        break
      }
      case 'resize': {
        const r = resize(d.original, d.edge, p)
        if (r.width >= 2 && r.height >= 2) select(r)
        break
      }
      case 'move':
        select(move(d.original, p.x - d.start.x, p.y - d.start.y, view))
        break
      case 'draw': {
        let to = limit(p, selection!)
        if (e.shiftKey && (d.mark.tool === 'line' || d.mark.tool === 'arrow')) {
          const a = d.start,
            dx = to.x - a.x,
            dy = to.y - a.y
          if (Math.abs(dx) * 0.414 > Math.abs(dy)) to.y = a.y
          else if (Math.abs(dy) * 0.414 > Math.abs(dx)) to.x = a.x
          else {
            const length = Math.min(Math.abs(dx), Math.abs(dy))
            to = { x: a.x + Math.sign(dx) * length, y: a.y + Math.sign(dy) * length }
          }
        }
        d.mark.points?.push(to)
        const next = { ...d.mark, to }
        if (end) {
          if (next.points || Math.hypot(d.start.x - to.x, d.start.y - to.y) > 2) add(next)
          setDraft(undefined)
        } else setDraft(next)
        break
      }
    }
  }
  function finish(action: Output | 'ocr') {
    if (busy || !selection || !view || drag.current) return
    void run(async () => {
      setBusy(action === 'ocr' ? '正在本机识别文字…' : '正在处理图片…')
      try {
        const png = await encode(renderSelection(image.current!, view, selection, marks))
        if (action === 'ocr') {
          const result = await api.ocr(png)
          if (!result) notice('未识别到文字，请调整选区后再试')
          else recognize(result)
        } else await api.finish({ action, png, bounds: selection })
      } finally {
        setBusy('')
      }
    })
  }
  function session(mode: Mode) {
    if (!selection || busy) return
    if (marks.length) {
      notice('长截图和录屏从原始屏幕获取画面，请先撤销标注')
      return
    }
    if (!view) return
    void run(async () => {
      if (mode === 'record') return api.session(mode, selection)
      setBusy('正在准备首屏…')
      try {
        const firstFrame = await encode(renderSelection(image.current!, view, selection, []))
        await api.session(mode, selection, firstFrame)
      } finally {
        setBusy('')
      }
    })
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (studio || (e.target instanceof HTMLInputElement && e.key.startsWith('Arrow'))) return
      if (e.isComposing || typing || recognized !== null || e.target instanceof HTMLTextAreaElement) return
      const cmd = e.metaKey || e.ctrlKey
      const k = e.key.toLowerCase()
      if (k === 'escape') {
        void close()
        return
      }
      if (!view || busy || drag.current) return
      if (cmd && k === 'a') {
        e.preventDefault()
        if (!selection && page.screen) void api.claim()
        select(view)
        hide(false)
        return
      }
      if (!selection) {
        if (k === 'c' && hex) void run(() => api.text(e.shiftKey ? rgb : hex, 'copy'))
        if (page.screen && k === 'd' && !cmd) void run(api.recall)
        return
      }
      if (k === ' ') {
        e.preventDefault()
        hide(!hidden)
        return
      }
      if (k === 'enter' || (cmd && k === 'c')) {
        e.preventDefault()
        finish('copy')
        return
      }
      if (cmd) {
        e.preventDefault()
        if (k === 's') finish('save')
        if (k === 't') finish('pin')
        if (k === 'z') e.shiftKey ? redo() : undo()
        if (k === 'y') redo()
        return
      }
      if (k === 'b') styleImage()
      if (k === 'o') finish('ocr')
      if (k === 'v') choose(null)
      const next = tools.find((t) => t[2].toLowerCase() === k)
      if (next) choose(next[0] === tool ? null : next[0])
      if (k.startsWith('arrow')) {
        const n = e.shiftKey ? 10 : 1
        select(
          move(
            selection,
            k === 'arrowleft' ? -n : k === 'arrowright' ? n : 0,
            k === 'arrowup' ? -n : k === 'arrowdown' ? n : 0,
            view,
          ),
        )
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })

  const crop =
    selection && view && pixels(selection, view, image.current!.naturalWidth, image.current!.naturalHeight)
  return (
    <div
      className={'editor ' + (page.screen ? 'screen' : 'image-mode')}
      onContextMenu={(e) => {
        e.preventDefault()
        if (recognized !== null || studio) return
        if (typing) type(undefined)
        else if (tool) choose(null)
        else void close()
      }}
    >
      <div
        className="stage"
        onPointerDown={down}
        onPointerMove={(e) => update(e)}
        onPointerUp={(e) => update(e, true)}
        onPointerCancel={() => {
          drag.current = null
          setDraft(undefined)
          setCursor(null)
        }}
        onDoubleClick={(e) => {
          if (selection && !tool && inside({ x: e.clientX, y: e.clientY }, selection)) finish('copy')
        }}
      >
        <img
          className="source"
          style={view ? screenStyle(view) : { opacity: 0 }}
          crossOrigin="anonymous"
          src={page.source}
          ref={image}
          draggable={false}
          alt=""
          onLoad={load}
          onError={() => notice('图片载入失败，请按 Esc 退出')}
        />
        {view && selection && crop ? (
          <>
            <div
              style={{
                ...screenStyle(selection),
                cursor: tool === 'text' ? 'text' : tool ? 'crosshair' : 'move',
              }}
              className="selection"
            >
              {handles.map((h) => (
                <i className={'handle ' + h} key={h} data-edge={h} style={{ cursor: h + '-resize' }} />
              ))}
            </div>
            {(marks.length > 0 || spotlight) && (
              <AnnotationLayer
                key="marks"
                image={image}
                view={view}
                selection={selection}
                marks={marks}
                draft={spotlight}
              />
            )}
            {draft && !spotlight && (
              <AnnotationLayer
                key="preview"
                image={image}
                view={view}
                selection={selection}
                marks={emptyLayer}
                draft={draft}
              />
            )}
            {!hidden && (
              <span
                className="measure"
                style={{
                  left: clamp(selection.x, 3, innerWidth - 126),
                  top: selection.y > 32 ? selection.y - 32 : selection.y + 8,
                }}
              >
                {crop.width} × {crop.height}
              </span>
            )}
          </>
        ) : (
          <div className="scrim" />
        )}
        {showLoupe && cursor && (
          <div
            className="loupe"
            style={{
              left: cursor.x + (cursor.x + 185 > innerWidth ? -175 : 20),
              top: cursor.y + (cursor.y + 205 > innerHeight ? -192 : 20),
            }}
          >
            <canvas width="17" height="13" ref={loupe} />
            <i />
            <span>
              <b style={{ background: hex }} />
              {hex}
              <kbd>C</kbd>
            </span>
            <span className="rgb">
              {rgb}
              <kbd>⇧ C</kbd>
            </span>
          </div>
        )}
      </div>
      {!selection && (
        <div className="guide">
          拖动框选
          <span />
          单击全屏 <span /> D 上次选区
          <span />
          Esc 取消
        </div>
      )}
      {typing && selection && (
        <textarea
          autoFocus
          ref={editing}
          className="add-text"
          rows={2}
          style={{
            left: typing.from.x,
            top: typing.from.y,
            fontSize: 14 + typing.width * 2,
            color: typing.color,
            opacity: typing.opacity,
            width: Math.max(30, Math.min(420, right(selection) - typing.from.x)),
            maxHeight: Math.max(32, bottom(selection) - typing.from.y),
          }}
          onBlur={commitText}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.nativeEvent.isComposing) return
            if (e.key === 'Escape') {
              e.preventDefault()
              type(undefined)
            }
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              commitText()
            }
          }}
        />
      )}
      {selection && !hidden && !drag.current && !busy && (
        <Toolbar
          selected={selection}
          tool={tool}
          choose={choose}
          color={color}
          setColor={setColor}
          size={size}
          setSize={setSize}
          opacity={opacity}
          setOpacity={setOpacity}
          styleImage={styleImage}
          canUndo={!!marks.length}
          canRedo={!!redoStack.length}
          undo={undo}
          redo={redo}
          screen={page.screen}
          finish={finish}
          session={session}
        />
      )}
      {busy && (
        <div className="busy">
          <LoaderCircle />
          {busy}
        </div>
      )}
      {studio && selection && (
        <FrameStudio base={studio} selection={selection} leave={() => setStudio(undefined)} />
      )}
      {recognized !== null && (
        <Modal title="识别文字" close={() => recognize(null)}>
          <textarea className="result" value={recognized} onChange={(e) => recognize(e.target.value)} />
          <footer>
            <button onClick={() => recognize(null)}>返回标注</button>
            <button disabled={!recognized.trim()} onClick={() => run(() => api.text(recognized, 'pin'))}>
              <Pin />
              文字贴图
            </button>
            <button
              className="primary"
              disabled={!recognized.trim()}
              onClick={() => run(() => api.text(recognized, 'copy'))}
            >
              <Copy />
              复制文字
            </button>
          </footer>
        </Modal>
      )}
      {toast}
    </div>
  )
}
