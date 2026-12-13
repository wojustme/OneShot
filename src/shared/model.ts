export type Bytes = Uint8Array<ArrayBuffer>
export type Point = { x: number; y: number }
export type Rect = Point & { width: number; height: number }
export type Capture = 'area' | 'full' | 'window'
export type Output = 'copy' | 'save' | 'pin'
export const videoChunkSize = 4 * 1024 * 1024
export type Mode = 'scroll' | 'record'
export type LoginStatus = 'enabled' | 'disabled' | 'approval' | 'unavailable'
export type Preferences = {
  theme: 'light' | 'dark' | 'system'
  captureKey: string
  pinKey: string
  toggleKey: string
  saveCopy: boolean
  history: boolean
  magnifier: boolean
  pinCopy: boolean
}
export const defaults: Preferences = {
  theme: 'system',
  captureKey: 'Control+1',
  pinKey: 'Control+2',
  toggleKey: 'Control+3',
  saveCopy: false,
  history: true,
  magnifier: true,
  pinCopy: false,
}
export interface Item {
  id: string
  time: number
  width: number
  height: number
}
export type PinStatus = { count: number; hidden: boolean }
export type State = {
  pins: PinStatus
  prefs: Preferences
  items: Item[]
  conflicts: string[]
  version: string
}
export type Init<Source = string> =
  | { kind: 'home' }
  | { kind: 'countdown'; deadline: number }
  | { kind: 'pin'; source: Source }
  | { kind: 'pin'; text: string }
  | { kind: 'picker'; choices: { id: string; title: string; url: string }[] }
  | { kind: 'editor'; source: Source; screen: boolean; selectAll: boolean; magnifier: boolean }
  | {
      kind: 'session'
      mode: Mode
      crop: Rect
      firstFrame?: Bytes
      size: { width: number; height: number }
    }
export type Signal =
  | { kind: 'pins'; pins: PinStatus }
  | { kind: 'recall'; bounds: Rect }
  | { kind: 'round'; rounded: boolean }
  | { kind: 'refresh' | 'stop' | 'settings' }
  | { kind: 'notice'; message: string; permission?: boolean }
export type Finish = { action: Output; png: Uint8Array; bounds: Rect; inset?: number }
export type Api = {
  init(): Promise<Init>
  thumbnail(id: string): Promise<string>
  state(): Promise<State>
  loginItem(enabled?: boolean): Promise<LoginStatus>
  configure(patch: Partial<Preferences>): Promise<State>
  start(mode: Capture, delay?: number): Promise<void>
  choose(ids: string[]): Promise<Bytes[]>
  recall(): Promise<void>
  togglePins(): Promise<void>
  nudgePin(dx: number, dy: number): Promise<void>
  paste(pin: boolean): Promise<void>
  open(): Promise<void>
  edit(bytes: Uint8Array): Promise<void>
  history(id: string, action: Output | 'edit' | 'delete' | 'clear'): Promise<boolean>
  finish(payload: Finish): Promise<boolean>
  text(value: string, action: 'copy' | 'pin'): Promise<void>
  ocr(bytes: Uint8Array): Promise<string>
  session(mode: Mode, crop: Rect, firstFrame?: Bytes): Promise<void>
  nextFrame(): Promise<Bytes>
  recording(live: boolean): Promise<void>
  movePin(action: 'start' | 'move' | 'end'): Promise<void>
  saveVideo(size: number): Promise<boolean>
  videoChunk(bytes: Uint8Array | null): Promise<void>
  pin(action: 'menu' | 'close' | 'save' | 'copy' | 'edit' | 'reset' | 'round'): Promise<void>
  zoom(delta: number): Promise<void>
  claim(): Promise<void>
  window(action: 'close' | 'minimize' | 'quit' | 'system'): Promise<void>
}
export type Bridge = Api & { mac: boolean; listen(handler: (signal: Signal) => void): () => void }
