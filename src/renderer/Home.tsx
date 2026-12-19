import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import {
  AppWindow,
  Check,
  ChevronDown,
  ClipboardPaste,
  Copy,
  Download,
  FolderOpen,
  Eye,
  EyeOff,
  History,
  ImagePlus,
  Keyboard,
  Minus,
  Monitor,
  MousePointer2,
  Pin,
  Scan,
  Settings2,
  Timer,
  Trash2,
  X,
} from 'lucide-react'
import type { Api, State } from '../shared/model'
import { api, close, Keys, Modal, mod, useNotice } from './common'
import { Settings } from './Settings'

function Thumbnail({ id }: { id: string }) {
  const image = useRef<HTMLImageElement>(null)
  const [source, setSource] = useState<string>()
  useEffect(() => {
    const target = image.current!
    let active = true
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting || !active) return
        observer.disconnect()
        api
          .thumbnail(id)
          .then((url) => {
            if (active) setSource(url)
          })
          .catch(() => {})
      },
      { root: target.closest('.grid'), rootMargin: '100px 0px' },
    )
    observer.observe(target)
    return () => {
      active = false
      observer.disconnect()
    }
  }, [id])
  return <img ref={image} src={source} alt={source ? '截图' : ''} />
}

function DelayMenu({ choose }: { choose: (seconds: number) => void }) {
  const menu = useRef<HTMLDivElement>(null)
  function navigate(e: ReactKeyboardEvent) {
    const popup = menu.current!
    if (e.key === 'Tab') return popup.hidePopover()
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return
    e.preventDefault()
    if (!popup.matches(':popover-open')) popup.showPopover()
    const items = Array.from(popup.querySelectorAll('button'))
    const current = items.findIndex((item) => item === document.activeElement)
    const last = items.length - 1
    const next = e.key === 'ArrowUp' ? (current <= 0 ? last : current - 1) : (current + 1) % items.length
    items[e.key === 'Home' ? 0 : e.key === 'End' ? last : next].focus()
  }
  return (
    <div className="delay" onKeyDown={navigate}>
      <button popoverTarget="delay-menu" aria-haspopup="menu">
        <span className="action-icon" aria-hidden="true">
          <Timer />
        </span>
        延时截图
        <ChevronDown className="dropdown-arrow" />
      </button>
      <div
        id="delay-menu"
        ref={menu}
        role="menu"
        aria-label="延时截图"
        popover="auto"
        onToggle={(e) => {
          if (e.newState === 'open' && !e.currentTarget.matches(':focus-within'))
            e.currentTarget.querySelector('button')?.focus()
        }}
      >
        {[3, 5, 10].map((n) => (
          <button
            key={n}
            role="menuitem"
            tabIndex={-1}
            onClick={() => {
              menu.current?.hidePopover()
              choose(n)
            }}
          >
            <Timer />
            {n} 秒后截图
          </button>
        ))}
      </div>
    </div>
  )
}

type Panel = 'settings' | 'keys' | 'clear' | 'permission' | null
export function Home() {
  const [state, update] = useState<State>()
  const [panel, set] = useState<Panel>(null)
  const [dragging, drag] = useState(false)
  const { toast, notice, run } = useNotice()
  const dismiss = () => set(null)
  const reload = async () => update(await api.state())
  useEffect(() => {
    void run(reload)
    let pending = false
    const refresh = () => {
      if (pending && !document.hidden) {
        pending = false
        void run(reload)
      }
    }
    document.addEventListener('visibilitychange', refresh)
    const unlisten = api.listen((s) => {
      if (s.kind === 'pins') update((prev) => (prev ? { ...prev, pins: s.pins } : prev))
      if (s.kind === 'refresh') {
        pending = true
        refresh()
      }
      if (s.kind === 'settings') set('settings')
      if (s.kind === 'notice') {
        if (s.permission) set('permission')
        else notice(s.message)
      }
    })
    return () => {
      document.removeEventListener('visibilitychange', refresh)
      unlisten()
    }
  }, [])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (panel) return
      if (e.ctrlKey || e.metaKey) {
        if (e.code === 'KeyV') {
          e.preventDefault()
          void run(() => api.paste(false))
        }
        if (e.code === 'KeyO') {
          e.preventDefault()
          void run(api.open)
        }
        if (e.code === 'Comma') {
          e.preventDefault()
          set('settings')
        }
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [panel])
  const file = async (f?: File) => {
    drag(false)
    if (!f || !['image/png', 'image/jpeg'].includes(f.type)) return notice('请拖入 PNG 或 JPEG 图片')
    if (f.size > 128 * 1024 * 1024) return notice('图片文件请控制在 128 MB 以内')
    await api.edit(new Uint8Array(await f.arrayBuffer()))
  }
  const history = (id: string, action: Parameters<Api['history']>[1]) =>
    run(async () => {
      const ok = await api.history(id, action)
      if (ok && action === 'copy') notice('已复制图片')
      if (ok && action === 'save') notice('已保存图片')
      if (action === 'delete' || action === 'clear') await reload()
    })
  if (!state) return <>{toast}</>
  const { prefs, items, conflicts } = state
  const title = conflicts.length ? '快捷键被占用，请修改' : '键盘快捷键'
  const hint = (key: string, enabled: boolean) => (enabled && !conflicts.includes(key) ? '  ' + key : '')
  const pinLabel = state.pins.hidden ? '显示全部贴图' : '隐藏全部贴图'
  return (
    <main
      className="home"
      onDragOver={(e) => {
        e.preventDefault()
        drag(true)
      }}
      onDragLeave={(e) => {
        if (!e.relatedTarget) drag(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        void run(() => file(e.dataTransfer.files[0]))
      }}
    >
      <header className="titlebar">
        <div className="brand">
          <img src="logo.svg" alt="" />
          OneShot
        </div>
        <div className="head-actions">
          {state.pins.count > 0 && (
            <button
              className="toggle-pins"
              aria-label={pinLabel}
              title={pinLabel + hint(prefs.toggleKey, prefs.toggleKeyEnabled)}
              onClick={() => run(api.togglePins)}
            >
              {state.pins.hidden ? <EyeOff /> : <Eye />} {state.pins.count} 张贴图
            </button>
          )}
          <button
            title={title}
            aria-label="键盘快捷键"
            className={'icon ' + (conflicts.length ? 'conflict' : '')}
            onClick={() => set('keys')}
          >
            <Keyboard />
          </button>
          <button title="偏好设置" aria-label="偏好设置" className="icon" onClick={() => set('settings')}>
            <Settings2 />
          </button>
          {!api.mac && (
            <>
              <i />
              <button className="icon" aria-label="最小化" onClick={() => api.window('minimize')}>
                <Minus />
              </button>
              <button className="icon" aria-label="关闭" onClick={close}>
                <X />
              </button>
            </>
          )}
        </div>
      </header>
      <section className="hero">
        <div className="frame">
          {[1, 2, 3, 4].map((i) => (
            <i key={i} />
          ))}
          <MousePointer2 />
        </div>
        <h1>区域截图</h1>
        <p>拖动框选屏幕区域，松开后即可标注</p>
        <button className="primary capture" onClick={() => run(() => api.start('area'))}>
          <Scan />
          开始截图
          {prefs.captureKeyEnabled && !conflicts.includes(prefs.captureKey) && (
            <Keys value={prefs.captureKey} />
          )}
        </button>
      </section>
      <nav className="actions">
        <button onClick={() => run(() => api.start('window'))}>
          <span className="action-icon" aria-hidden="true">
            <AppWindow />
          </span>
          窗口截图
        </button>
        <button onClick={() => run(() => api.start('full'))}>
          <span className="action-icon" aria-hidden="true">
            <Monitor />
          </span>
          全屏截图
        </button>
        <DelayMenu choose={(seconds) => run(() => api.start('area', seconds))} />
        <button
          title={'贴出剪贴板中的图片或文字' + hint(prefs.pinKey, prefs.pinKeyEnabled)}
          onClick={() => run(() => api.paste(true))}
        >
          <span className="action-icon" aria-hidden="true">
            <ClipboardPaste />
          </span>
          剪贴板贴图
        </button>
        <button onClick={() => run(api.open)}>
          <span className="action-icon" aria-hidden="true">
            <FolderOpen />
          </span>
          打开图片
        </button>
      </nav>
      <section className="recent">
        <div className="section-title">
          <h2>
            <History />
            最近截图
            {items.length > 0 && <span className="count-pill">{items.length}</span>}
          </h2>
          {items.length > 0 && (
            <button className="clear" onClick={() => set('clear')}>
              <Trash2 />
              清空记录
            </button>
          )}
        </div>
        {items.length === 0 ? (
          <button className="empty" onClick={() => run(api.open)}>
            <span className="empty-art">
              <i />
              <ImagePlus />
            </span>
            <strong>{prefs.history ? '还没有截图' : '截图历史已关闭'}</strong>
            <span>
              拖入图片，或按 <Keys value={mod + '+V'} /> 粘贴图片进行标注
            </span>
          </button>
        ) : (
          <div className="grid">
            {items.map((item) => (
              <div className="shot" key={item.id}>
                <button className="thumb" title="打开并标注" onClick={() => history(item.id, 'edit')}>
                  <Thumbnail id={item.id} />
                </button>
                <div className="shot-info">
                  <span>
                    {new Date(item.time).toLocaleString('zh-CN', {
                      month: '2-digit',
                      day: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                      hour12: false,
                    })}
                  </span>
                  <span>
                    {item.width} × {item.height}
                  </span>
                </div>
                <div className="item-actions">
                  {(
                    [
                      ['copy', '复制', Copy],
                      ['pin', '贴图', Pin],
                      ['save', '保存', Download],
                      ['delete', '移除记录', Trash2],
                    ] as const
                  ).map(([key, label, Icon]) => (
                    <button
                      key={key}
                      className="icon"
                      title={label}
                      aria-label={label}
                      onClick={() => history(item.id, key)}
                    >
                      <Icon />
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
      {dragging && (
        <div className="drop">
          <ImagePlus />
          松开以标注图片
        </div>
      )}
      {(panel === 'settings' || panel === 'keys') && (
        <Settings
          keysOnly={panel === 'keys'}
          switchTab={(k) => set(k ? 'keys' : 'settings')}
          state={state}
          update={update}
          close={dismiss}
        />
      )}
      {panel === 'clear' && (
        <Modal title="清空截图记录？" close={dismiss}>
          <p>将删除 OneShot 中的 {items.length} 张历史截图，已另存的图片会保留。</p>
          <footer>
            <button onClick={dismiss}>取消</button>
            <button
              className="danger"
              onClick={() => {
                dismiss()
                void history('', 'clear')
              }}
            >
              清空记录
            </button>
          </footer>
        </Modal>
      )}
      {panel === 'permission' && (
        <Modal title="需要屏幕录制权限" close={dismiss}>
          <p>
            在系统设置的「隐私与安全性 → 屏幕与系统音频录制」中允许
            OneShot，然后退出并重新打开。开发模式下应用可能显示为 Electron。
          </p>
          <footer>
            <button onClick={dismiss}>稍后再说</button>
            <button className="primary" onClick={() => api.window('system')}>
              <Check />
              打开系统设置
            </button>
          </footer>
        </Modal>
      )}
      {toast}
    </main>
  )
}
