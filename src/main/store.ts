import { app, nativeImage, type NativeImage } from 'electron'
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { defaults, type Preferences, type Item } from '../shared/model'

const dir = join(app.getPath('userData'), 'shots')
const config = join(app.getPath('userData'), 'settings.json')
const maxItems = 30
const cache = new Map<string, Item>()

function check(value: unknown): Preferences {
  const options = { ...defaults, ...(value as Partial<Preferences>) }
  const key = /^(?:(?:Control|Alt|Shift|Command)\+){1,4}(?:[A-Z0-9]|F(?:[1-9]|1[0-2]))$/
  for (const k of Object.keys(defaults) as (keyof Preferences)[]) {
    if (typeof options[k] !== typeof defaults[k]) throw Error('设置值无效')
  }
  if (!['light', 'dark', 'system'].includes(options.theme)) throw Error('显示模式无效')
  const keys = [options.captureKey, options.pinKey, options.toggleKey]
  if (!keys.every((k) => key.test(k))) throw Error('快捷键需要修饰键和字母、数字或功能键')
  if (new Set(keys).size !== keys.length) throw Error('三个全局快捷键不能重复')
  return options
}

export function preferences(): Preferences {
  try {
    const stored = JSON.parse(readFileSync(config, 'utf8'))
    // Keep existing shortcuts when upgrading from a version without a visibility key.
    if (stored.toggleKey === undefined)
      stored.toggleKey = ['Control+3', 'Control+4', 'Control+5'].find(
        (k) => ![stored.pinKey, stored.captureKey].includes(k),
      )
    return check(stored)
  } catch {
    return { ...defaults }
  }
}

export function savePreferences(value: Preferences) {
  const prefs = check(value)
  writeFileSync(config + '.tmp', JSON.stringify(prefs), { mode: 0o600 })
  renameSync(config + '.tmp', config)
  return prefs
}

function ids() {
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  return readdirSync(dir)
    .filter((s) => /^\d{13}-[a-f0-9-]{36}\.png$/.test(s))
    .sort()
    .reverse()
}
export function getImage(id: string) {
  if (!ids().includes(id)) throw Error('找不到这张截图')
  const image = nativeImage.createFromPath(join(dir, id))
  if (image.isEmpty()) throw Error('无法读取图片')
  return image
}
export function remove(id: string) {
  if (!ids().includes(id)) return
  unlinkSync(join(dir, id))
  cache.delete(id)
}
export function clear() {
  for (const id of ids()) remove(id)
}
export function recent() {
  const files = ids()
  for (const id of files.slice(maxItems)) remove(id)
  return files.slice(0, maxItems).flatMap((id) => {
    const item = cache.get(id)
    if (item) return [item]
    try {
      const image = getImage(id)
      const { width, height } = image.getSize()
      const thumb = image.resize(
        width / height > 1.6 ? { width: Math.min(480, width) } : { height: Math.min(300, height) },
      )
      const result = {
        id,
        time: Number(id.slice(0, 13)),
        width,
        height,
        thumb: 'data:image/jpeg;base64,' + thumb.toJPEG(83).toString('base64'),
      }
      cache.set(id, result)
      return [result]
    } catch {
      return []
    }
  })
}
export function remember(image: NativeImage) {
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const id = Date.now() + '-' + randomUUID() + '.png'
  writeFileSync(join(dir, id), image.toPNG(), { mode: 0o600 })
  for (const old of ids().slice(maxItems)) remove(old)
}
