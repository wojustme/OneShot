import {
  createElement,
  startTransition,
  useEffect,
  useId,
  useOptimistic,
  useState,
  type KeyboardEvent,
} from 'react'
import { ChevronDown, Monitor, Moon, Sun } from 'lucide-react'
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

function Toggle({ desc, ...props }: SwitchProps & { desc?: string }) {
  const id = useId()
  return (
    <div className="row">
      <div>
        {props.label}
        {desc && <small id={id}>{desc}</small>}
      </div>
      <Switch {...props} describedBy={desc ? id : undefined} />
    </div>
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

  let desc = '登录后在后台运行，不弹出主窗口。'
  if (status === 'unavailable') desc = '安装 OneShot 后可开启。'
  if (status === 'approval') desc = '请在系统设置的「通用 → 登录项与扩展」中允许 OneShot。'
  return (
    <Toggle
      label="开机启动"
      checked={status === 'enabled'}
      disabled={busy || !status || status === 'unavailable' || status === 'approval'}
      desc={error || desc}
      onChange={sync}
    />
  )
}

type SettingsProps = { state: State; update: (s: State) => void; close: () => void; keysOnly: boolean }
export function Settings({ state, update, close, keysOnly }: SettingsProps) {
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
  const toggle = (name: 'magnifier' | 'history' | 'pinCopy' | 'saveCopy', label: string, desc?: string) => (
    <Toggle label={label} desc={desc} checked={prefs[name]} onChange={(value) => save({ [name]: value })} />
  )
  return (
    <Modal title={keysOnly ? '键盘快捷键' : '偏好设置'} close={close}>
      <div className="rows settings">
        {!keysOnly && (
          <>
            <div className="row">
              <span>外观</span>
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
            </div>
            <LoginToggle />
            {toggle('magnifier', '框选时显示放大镜')}
            {toggle('saveCopy', '保存截图时同时复制图片')}
            {toggle('pinCopy', '贴图时同时复制图片')}
            {toggle(
              'history',
              '保留最近截图',
              '最多在本机保存 30 张。关闭后不再新增，已有记录可在首页清空。',
            )}
          </>
        )}
        <div className="group-title">
          全局快捷键{' '}
          <button title="恢复默认组合并启用全部快捷键" onClick={() => save(shortcutDefaults)}>
            恢复默认
          </button>
        </div>
        {shortcuts.map(({ key, enabled, label }) => (
          <div className="row" key={key}>
            <span>{label}</span>
            <button
              className="hotkey"
              aria-label={'更改' + label + '快捷键，当前为 ' + prefs[key]}
              aria-invalid={prefs[enabled] && conflicts.includes(prefs[key])}
              data-enabled={prefs[enabled]}
              title={prefs[enabled] ? '点击更改快捷键' : '已停用，仍可修改按键组合'}
              onClick={() => record(key)}
              onBlur={() => record('')}
              onKeyDown={(e) => listen(e, key)}
            >
              {recording === key ? '按下快捷键…' : <Keys value={prefs[key]} />}
            </button>
            <Switch
              label={label + '快捷键'}
              checked={prefs[enabled]}
              onChange={(value) => save({ [enabled]: value })}
            />
          </div>
        ))}
        {(error || conflicts.length > 0) && (
          <p role="alert" className="warning">
            {error || '标出的快捷键已被占用，请更改组合或关闭该快捷键。'}
          </p>
        )}
        {keysOnly ? (
          <>
            <div className="group-title">截图时</div>
            {[
              ['复用上次选区（框选前）', 'D'],
              ['全选', mod + '+A'],
              ['美化截图', 'B'],
              ['直线', 'L'],
              ['局部高亮', 'F'],
              ['复制选区', 'Enter'],
              ['保存图片', mod + '+S'],
              ['贴到屏幕', mod + '+T'],
              ['识别文字', 'O'],
              ['撤销 / 重做', mod + '+Z'],
              ['显示或隐藏工具栏', 'Space'],
              ['复制 HEX 色值（框选前）', 'C'],
              ['复制 RGB 色值（框选前）', 'Shift+C'],
              ['取消', 'Esc'],
            ].map(([label, key]) => (
              <div className="row" key={label}>
                <span>{label}</span>
                <div>
                  <Keys value={key} />
                  {label.startsWith('撤销') && (
                    <>
                      {' '}
                      / <Keys value={mod + '+Shift+Z'} />
                    </>
                  )}
                </div>
              </div>
            ))}
          </>
        ) : (
          <div className="about">
            OneShot {state.version}
            <button onClick={() => api.window('quit')}>退出 OneShot</button>
          </div>
        )}
      </div>
    </Modal>
  )
}
