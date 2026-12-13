import { useEffect, useId, useState, type KeyboardEvent } from 'react'
import { defaults, type LoginStatus, type State, type Preferences } from '../shared/model'
import { api, errorText, Keys, Modal, mod } from './common'

type ToggleProps = {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
  desc?: string
  disabled?: boolean
}
function Toggle({ label, checked, onChange, desc, disabled }: ToggleProps) {
  const id = useId()
  return (
    <div className="row">
      <div>
        {label}
        {desc && <small id={id}>{desc}</small>}
      </div>
      <button
        aria-label={label}
        aria-describedby={desc ? id : undefined}
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
      />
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

  let desc = '登录后在后台运行，可直接用快捷键截图。'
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
  function listen(e: KeyboardEvent, name: 'pinKey' | 'captureKey' | 'toggleKey') {
    if (!recording) return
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
  const shortcut = (label: string, name: 'captureKey' | 'pinKey' | 'toggleKey') => (
    <div className="row">
      <span>{label}</span>
      <button
        className="hotkey"
        title="点击更改快捷键"
        onClick={() => record(name)}
        onBlur={() => record('')}
        onKeyDown={(e) => listen(e, name)}
      >
        {recording === name ? '按下快捷键…' : <Keys value={prefs[name]} />}
      </button>
    </div>
  )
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
                aria-label="外观"
                value={prefs.theme}
                onChange={(e) => save({ theme: e.target.value as Preferences['theme'] })}
              >
                <option value="system">跟随系统</option>
                <option value="light">浅色</option>
                <option value="dark">深色</option>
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
          <button
            onClick={() =>
              save({
                captureKey: defaults.captureKey,
                pinKey: defaults.pinKey,
                toggleKey: defaults.toggleKey,
              })
            }
          >
            恢复默认
          </button>
        </div>
        {shortcut('区域截图 / 结束录制', 'captureKey')}
        {shortcut('剪贴板贴图', 'pinKey')}
        {shortcut('隐藏 / 显示全部贴图', 'toggleKey')}
        {(error || conflicts.length > 0) && (
          <p className="warning">{error || '快捷键已被占用，请点击右侧的按键组合进行修改。'}</p>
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
