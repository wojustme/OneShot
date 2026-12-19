import {
  createElement,
  startTransition,
  useEffect,
  useId,
  useOptimistic,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import {
  ChevronDown,
  ClipboardCheck,
  ClipboardPaste,
  Eye,
  History,
  Info,
  Keyboard,
  LogOut,
  Monitor,
  Moon,
  Palette,
  Pin,
  Power,
  RotateCcw,
  Scan,
  SlidersHorizontal,
  Sun,
  ZoomIn,
  type LucideIcon,
} from 'lucide-react'
import {
  shortcutDefaults,
  shortcuts,
  type ShortcutKey,
  type LoginStatus,
  type State,
  type Preferences,
} from '../shared/model'
import { api, errorText, Keys, Modal, mod } from './common'

const themes = [
  { value: 'system', label: '跟随系统', Icon: Monitor },
  { value: 'light', label: '浅色', Icon: Sun },
  { value: 'dark', label: '深色', Icon: Moon },
] as const

const shortcutIcons: Record<ShortcutKey, { Icon: LucideIcon; tone: string; desc: string }> = {
  captureKey: { Icon: Scan, tone: 'blue', desc: '随时发起框选截图，或停止正在进行的录屏' },
  pinKey: { Icon: ClipboardPaste, tone: 'purple', desc: '将剪贴板中的图片或文字直接置顶到桌面' },
  toggleKey: { Icon: Eye, tone: 'teal', desc: '一键暂时隐藏或恢复桌面上所有贴图窗口' },
}

const editorShortcuts = [
  {
    group: '选区与取色',
    items: [
      ['复用上次选区（框选前）', 'D'],
      ['选中当前整屏', mod + '+A'],
      ['复制 HEX 色值（框选前）', 'C'],
      ['复制 RGB 色值（框选前）', 'Shift+C'],
      ['显隐工具栏', 'Space'],
      ['取消当前操作', 'Esc'],
    ],
  },
  {
    group: '标注与输出',
    items: [
      ['美化截图背景', 'B'],
      ['直线 / 局部高亮', 'L / F'],
      ['识别画面文字 (OCR)', 'O'],
      ['撤销 / 重做', mod + '+Z'],
      ['复制选区截图', 'Enter'],
      ['保存 / 贴到屏幕', mod + '+S / ' + mod + '+T'],
    ],
  },
] as const

type SwitchProps = {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
  describedBy?: string
  disabled?: boolean
}
function Switch({ label, checked, onChange, disabled, describedBy }: SwitchProps) {
  return (
    <button
      aria-label={label}
      aria-describedby={describedBy}
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    />
  )
}

function SettingRow({
  Icon,
  tone,
  label,
  desc,
  descId,
  children,
}: {
  Icon: LucideIcon
  tone: string
  label: string
  desc?: string
  descId?: string
  children: ReactNode
}) {
  return (
    <div className="row setting-row">
      <div className="row-main">
        <span className={'row-icon tone-' + tone} aria-hidden="true">
          <Icon />
        </span>
        <div className="row-copy">
          <span className="row-title">{label}</span>
          {desc && <small id={descId}>{desc}</small>}
        </div>
      </div>
      <div className="row-control">{children}</div>
    </div>
  )
}

function Toggle({
  Icon,
  tone,
  desc,
  ...props
}: SwitchProps & { Icon: LucideIcon; tone: string; desc?: string }) {
  const id = useId()
  return (
    <SettingRow Icon={Icon} tone={tone} label={props.label} desc={desc} descId={desc ? id : undefined}>
      <Switch {...props} describedBy={desc ? id : undefined} />
    </SettingRow>
  )
}

function LoginToggle() {
  const [status, setStatus] = useState<LoginStatus>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function sync(enabled?: boolean) {
    setBusy(true)
    try {
      setStatus(await api.loginItem(enabled))
      setError('')
    } catch {
      setError(
        api.mac
          ? '请从「应用程序」打开 OneShot，并检查系统设置中的登录项。'
          : '请在 Windows 设置的「应用 → 启动」中检查 OneShot。',
      )
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    const refresh = () => void sync()
    refresh()
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [])

  let desc = '登录后在状态栏静默待命，不自动弹出主窗口'
  if (status === 'unavailable') desc = '将 OneShot 安装到应用程序目录后可开启'
  if (status === 'approval') desc = '请在系统设置的「通用 → 登录项与扩展」中允许 OneShot'
  return (
    <Toggle
      Icon={Power}
      tone="green"
      label="开机启动"
      checked={status === 'enabled'}
      disabled={busy || !status || status === 'unavailable' || status === 'approval'}
      desc={error || desc}
      onChange={sync}
    />
  )
}

function KeySequence({ value }: { value: string }) {
  const parts = value.split(' / ')
  return (
    <span className="key-combo">
      {parts.map((part, index) => (
        <span key={part} className="key-part">
          {index > 0 && <em className="key-sep">/</em>}
          <Keys value={part} />
        </span>
      ))}
    </span>
  )
}

type SettingsProps = {
  state: State
  update: (s: State) => void
  close: () => void
  keysOnly: boolean
  switchTab?: (keysOnly: boolean) => void
}
export function Settings({ state, update, close, keysOnly, switchTab }: SettingsProps) {
  const { prefs, conflicts } = state
  const [theme, previewTheme] = useOptimistic(prefs.theme)
  const [recording, record] = useState('')
  const [error, setError] = useState('')
  const save = async (patch: Partial<Preferences>) => {
    try {
      setError('')
      update(await api.configure(patch))
    } catch (e) {
      setError(errorText(e))
    }
  }
  function listen(e: KeyboardEvent, name: ShortcutKey) {
    if (recording !== name) return
    e.preventDefault()
    e.stopPropagation()
    if (e.key === 'Escape') {
      record('')
      return
    }
    const code = e.code.replace(/^(Key|Digit)/, '')
    if (!/^([A-Z0-9]|F([1-9]|1[012]))$/.test(code)) return
    const keys = [
      e.ctrlKey && 'Control',
      api.mac && e.metaKey && 'Command',
      e.altKey && 'Alt',
      e.shiftKey && 'Shift',
    ].filter(Boolean)
    if (!keys.length) {
      setError('请同时按住 Ctrl、Shift、Alt 或 ⌘ 等修饰键')
      return
    }
    record('')
    void save({ [name]: [...keys, code].join('+') })
  }
  const toggle = (
    name: 'magnifier' | 'history' | 'pinCopy' | 'saveCopy',
    Icon: LucideIcon,
    tone: string,
    label: string,
    desc: string,
  ) => (
    <Toggle
      Icon={Icon}
      tone={tone}
      label={label}
      desc={desc}
      checked={prefs[name]}
      onChange={(value) => save({ [name]: value })}
    />
  )

  const switcher = switchTab && (
    <div className="modal-tabs" role="tablist" aria-label="设置视图">
      <button
        type="button"
        role="tab"
        aria-selected={!keysOnly}
        className={!keysOnly ? 'active' : ''}
        onClick={() => switchTab(false)}
      >
        <SlidersHorizontal />
        常规偏好
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={keysOnly}
        className={keysOnly ? 'active' : ''}
        onClick={() => switchTab(true)}
      >
        <Keyboard />
        快捷键一览
      </button>
    </div>
  )

  return (
    <Modal
      title={keysOnly ? '键盘快捷键' : '偏好设置'}
      className="settings-dialog"
      headerExtra={switcher}
      close={close}
    >
      <div className="settings-body">
        {!keysOnly && (
          <>
            <section className="setting-section">
              <div className="group-title">通用与外观</div>
              <div className="setting-card">
                <SettingRow
                  Icon={Palette}
                  tone="blue"
                  label="外观"
                  desc="切换界面主题色，或自动跟随系统深浅色模式"
                >
                  <select
                    className="theme-select"
                    aria-label="外观"
                    value={theme}
                    onChange={(e) => {
                      const value = e.currentTarget.value as Preferences['theme']
                      startTransition(async () => {
                        previewTheme(value)
                        await save({ theme: value })
                      })
                    }}
                  >
                    <button type="button">
                      {createElement('selectedcontent')}
                      <ChevronDown className="dropdown-arrow" />
                    </button>
                    {themes.map(({ value, label, Icon }) => (
                      <option key={value} value={value}>
                        <Icon aria-hidden="true" />
                        {label}
                      </option>
                    ))}
                  </select>
                </SettingRow>
                <LoginToggle />
              </div>
            </section>

            <section className="setting-section">
              <div className="group-title">截图与贴图</div>
              <div className="toggle-grid">
                {toggle('magnifier', ZoomIn, 'indigo', '框选时显示放大镜', '对齐像素边缘并实时查看色值')}
                {toggle(
                  'saveCopy',
                  ClipboardCheck,
                  'teal',
                  '保存截图时同时复制图片',
                  '另存为文件后自动写入剪贴板',
                )}
                {toggle('pinCopy', Pin, 'purple', '贴图时同时复制图片', '置顶到桌面时保留剪贴板副本')}
                {toggle('history', History, 'amber', '保留最近截图', '本机最多保留 30 张历史截图')}
              </div>
            </section>
          </>
        )}

        <section className="setting-section">
          <div className="group-title">
            <span>全局快捷键</span>
            <button
              className="reset-btn"
              title="恢复默认组合并启用全部快捷键"
              onClick={() => save(shortcutDefaults)}
            >
              <RotateCcw />
              恢复默认
            </button>
          </div>
          <div className="setting-card">
            {shortcuts.map(({ key, enabled, label }) => {
              const meta = shortcutIcons[key]
              const isRecording = recording === key
              return (
                <SettingRow key={key} Icon={meta.Icon} tone={meta.tone} label={label} desc={meta.desc}>
                  <button
                    className="hotkey"
                    aria-label={'更改' + label + '快捷键，当前为 ' + prefs[key]}
                    aria-invalid={prefs[enabled] && conflicts.includes(prefs[key])}
                    data-enabled={prefs[enabled]}
                    data-recording={isRecording || undefined}
                    title={prefs[enabled] ? '点击更改快捷键' : '已停用，仍可修改按键组合'}
                    onClick={() => record(key)}
                    onBlur={() => record('')}
                    onKeyDown={(e) => listen(e, key)}
                  >
                    {isRecording ? '按下快捷键…' : <Keys value={prefs[key]} />}
                  </button>
                  <Switch
                    label={label + '快捷键'}
                    checked={prefs[enabled]}
                    onChange={(value) => save({ [enabled]: value })}
                  />
                </SettingRow>
              )
            })}
          </div>
          {(error || conflicts.length > 0) && (
            <p role="alert" className="warning">
              <Info aria-hidden="true" />
              <span>{error || '标出的快捷键已被占用，请更改组合或关闭该快捷键。'}</span>
            </p>
          )}
        </section>

        {keysOnly ? (
          <section className="setting-section">
            <div className="group-title">截图与标注操作</div>
            <div className="shortcut-columns">
              {editorShortcuts.map(({ group, items }) => (
                <div className="setting-card shortcut-card" key={group}>
                  <div className="subcard-title">{group}</div>
                  {items.map(([label, key]) => (
                    <div className="shortcut-item" key={label}>
                      <span>{label}</span>
                      <div>
                        {label.startsWith('撤销') ? (
                          <span className="key-combo">
                            <Keys value={key} />
                            <em className="key-sep">/</em>
                            <Keys value={mod + '+Shift+Z'} />
                          </span>
                        ) : (
                          <KeySequence value={key} />
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </section>
        ) : (
          <div className="about-card">
            <div className="about-brand">
              <img src="logo.svg" alt="" />
              <div>
                <div className="about-name">
                  <strong>OneShot</strong>
                  <span className="version-pill">v{state.version}</span>
                </div>
                <small>截图、录屏与文字识别均在本机离线完成</small>
              </div>
            </div>
            <button className="quit-btn" onClick={() => api.window('quit')}>
              <LogOut />
              退出 OneShot
            </button>
          </div>
        )}
      </div>
    </Modal>
  )
}
