import {
  Check,
  Circle,
  CircleDot,
  Download,
  Highlighter,
  MousePointer2,
  MoveDown,
  MoveUpRight,
  Pencil,
  Slash,
  Focus,
  SwatchBook,
  Pin,
  Redo2,
  ScanText,
  Square,
  Type,
  Undo2,
  Video,
  X,
  type LucideIcon,
} from 'lucide-react'
import { clamp, bottom, right } from '../shared/geometry'
import type { Rect, Mode, Output } from '../shared/model'
import type { Tool } from './paint'
import { api, close } from './common'

function Mosaic() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor">
      {Array.from({ length: 16 }, (_, i) => (
        <rect
          key={i}
          width="4.6"
          height="4.6"
          x={2 + 5 * (i % 4)}
          y={2 + 5 * Math.floor(i / 4)}
          opacity={(i + Math.floor(i / 4)) % 2 ? 0.34 : 1}
        />
      ))}
    </svg>
  )
}
export const tools = [
  ['rect', '矩形', 'R', Square],
  ['ellipse', '椭圆', 'E', Circle],
  ['line', '直线', 'L', Slash],
  ['arrow', '箭头', 'A', MoveUpRight],
  ['pen', '画笔', 'P', Pencil],
  ['highlight', '荧光笔', 'H', Highlighter],
  ['spotlight', '局部高亮', 'F', Focus],
  ['step', '序号', 'N', CircleDot],
  ['mosaic', '马赛克', 'M', Mosaic],
  ['text', '文字', 'T', Type],
] as const
const colors = ['#ff4242', '#ff8f23', '#ffcf24', '#22c77a', '#2088ff', '#9859f4', '#ffffff', '#171b24']
const mod = api.mac ? '⌘' : 'Ctrl+'
type Props = {
  selected: Rect
  screen: boolean
  tool: Tool | null
  choose: (tool: Tool | null) => void
  color: string
  setColor: (color: string) => void
  size: number
  setSize: (size: number) => void
  opacity: number
  setOpacity: (n: number) => void
  styleImage: () => void
  canUndo: boolean
  canRedo: boolean
  undo: () => void
  redo: () => void
  finish: (action: Output | 'ocr') => void
  session: (mode: Mode) => void
}
export function Toolbar(props: Props) {
  const { selected: r, screen, tool, choose, color, setColor, size, setSize, finish } = props
  const width = Math.min(innerWidth - 16, screen ? 738 : 662)
  const x = clamp(screen ? right(r) - width : (innerWidth - width) / 2, 8, innerWidth - width - 8)
  const palette = tool && tool !== 'spotlight'
  const height = palette ? 96 : 52
  const above = screen && bottom(r) + height + 12 > innerHeight && r.y > height + 12
  const y = screen
    ? above
      ? r.y - 56
      : Math.min(innerHeight - height - 8, bottom(r) + 11)
    : innerHeight - 60
  const button = (
    Icon: LucideIcon | typeof Mosaic,
    label: string,
    fn: () => unknown,
    active = false,
    disabled = false,
    style = '',
  ) => (
    <button
      key={label}
      title={label}
      aria-label={label}
      className={'icon ' + (active ? 'active ' : '') + style}
      disabled={disabled}
      onClick={fn}
    >
      <Icon />
    </button>
  )
  return (
    <div className={'tools ' + (above || !screen ? 'above' : '')} style={{ left: x, top: y, width }}>
      <div className="toolrow">
        {button(MousePointer2, '移动选区 V', () => choose(null), !tool)}
        {tools.map(([id, label, key, icon]) =>
          button(icon, label + ' ' + key, () => choose(id === tool ? null : id), id === tool),
        )}
        <i />
        {button(Undo2, '撤销 ' + mod + 'Z', props.undo, false, !props.canUndo)}
        {button(Redo2, '重做 ' + mod + 'Shift+Z', props.redo, false, !props.canRedo)}
        <i />
        {screen && button(MoveDown, '滚动长截图', () => props.session('scroll'))}
        {screen && button(Video, '区域录屏', () => props.session('record'))}
        {button(SwatchBook, '美化截图 B', props.styleImage)}
        {button(ScanText, '识别文字 O', () => finish('ocr'))}
        {button(Pin, '置顶贴图 ' + mod + 'T', () => finish('pin'))}
        {button(Download, '保存 ' + mod + 'S', () => finish('save'))}
        <i />
        {button(X, '取消 Esc', close, false, false, 'cancel')}
        {button(Check, '复制 Enter', () => finish('copy'), false, false, 'accept')}
      </div>
      {palette && (
        <div className="palette">
          {[2, 4, 7].map((v, i) => (
            <button
              key={v}
              onClick={() => setSize(v)}
              title={['细', '中', '粗'][i]}
              className={size === v ? 'active' : ''}
            >
              <span style={{ width: v + 3, height: v + 3 }} />
            </button>
          ))}
          {tool !== 'mosaic' && (
            <>
              <i />
              {colors.map((c) => (
                <button key={c} title={c} className={color === c ? 'chosen' : ''} onClick={() => setColor(c)}>
                  <span style={{ background: c }} />
                </button>
              ))}
              <i />
              <label className="alpha" title="标注不透明度">
                <input
                  aria-label="标注不透明度"
                  type="range"
                  min="10"
                  max="100"
                  step="5"
                  value={Math.round(props.opacity * 100)}
                  onChange={(e) => props.setOpacity(Number(e.target.value) / 100)}
                />
                <output>{Math.round(props.opacity * 100)}%</output>
              </label>
            </>
          )}
        </div>
      )}
    </div>
  )
}
