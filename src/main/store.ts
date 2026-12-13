import { open, readFile, unlink } from 'node:fs/promises'
import { dimensions, decode, picture, type Picture } from './image'
import { app, nativeImage } from 'electron'
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { defaults, shortcuts, type Preferences, type Item } from '../shared/model'

const dir = join(app.getPath('userData'), 'shots')
const config = join(app.getPath('userData'), 'settings.json')
const maxItems = 30
const cache = new Map<string, Item>()

function check(value: unknown): Preferences {
  const options = { ...defaults, ...(value as Partial<Preferences>) }
  const keyPattern = /^(?:(?:Control|Alt|Shift|Command)\+){1,4}(?:[A-Z0-9]|F(?:[1-9]|1[0-2]))$/
  for (const k of Object.keys(defaults) as (keyof Preferences)[]) {
    if (typeof options[k] !== typeof defaults[k]) throw Error('设置值无效')
  }
  if (!['light', 'dark', 'system'].includes(options.theme)) throw Error('显示模式无效')
  const active = new Set<string>()
  for (const { key, enabled } of shortcuts) {
    const value = options[key]
    if (!keyPattern.test(value)) throw Error('快捷键需要修饰键和字母、数字或功能键')
    if (!options[enabled]) continue
    if (active.has(value)) throw Error('已启用的快捷键不能重复，请先更改按键组合。')
    active.add(value)
  }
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
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /^\d{13}-[a-f0-9-]{36}\.png$/.test(entry.name))
    .map((entry) => entry.name)
    .sort()
    .reverse()
}

function pathFor(id: string) {
  if (!ids().includes(id)) throw Error('找不到这张截图')
  return join(dir, id)
}

export async function getImage(id: string) {
  return picture(await readFile(pathFor(id)))
}

function discard(id: string) {
  unlinkSync(join(dir, id))
  cache.delete(id)
}
export function remove(id: string) {
  if (ids().includes(id)) discard(id)
}
export function clear() {
  for (const id of ids()) discard(id)
}
function retained() {
  const files = ids()
  for (const id of files.slice(maxItems)) discard(id)
  return files.slice(0, maxItems)
}

async function metadata(id: string) {
  const cached = cache.get(id)
  if (cached) return cached
  const file = await open(join(dir, id), 'r')
  try {
    const header = Buffer.alloc(24)
    const { bytesRead } = await file.read(header, 0, header.length, 0)
    const item = { id, time: Number(id.slice(0, 13)), ...dimensions(header.subarray(0, bytesRead)) }
    cache.set(id, item)
    return item
  } finally {
    await file.close()
  }
}

export async function recent() {
  const items = await Promise.allSettled(retained().map(metadata))
  return items.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []))
}

// Bound simultaneous full-resolution decodes on providers without a thumbnail cache.
const lanes: Promise<unknown>[] = [Promise.resolve(), Promise.resolve()]
export function thumbnail(id: string) {
  const lane = lanes.shift()!
  const task = lane.then(() => makeThumbnail(id))
  lanes.push(task.catch(() => undefined))
  return task
}
async function makeThumbnail(id: string) {
  const item = cache.get(id)
  if (!item) throw Error('找不到这张截图')
  const { width, height } = item
  const k = Math.min(1, 480 / width, 300 / height)
  const size = { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) }
  const path = join(dir, id)
  let thumb
  try {
    thumb = await nativeImage.createThumbnailFromPath(path, size)
    if (thumb.isEmpty()) throw Error()
  } catch {
    // Some installations lack a system thumbnail provider.
    thumb = decode(await readFile(path)).resize(size)
  }
  return 'data:image/jpeg;base64,' + thumb.toJPEG(83).toString('base64')
}

export async function remember({ png, width, height }: Picture) {
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const time = Date.now()
  const id = time + '-' + randomUUID() + '.png'
  const file = join(dir, id)
  const handle = await open(file, 'wx', 0o600)
  try {
    await handle.writeFile(png)
  } catch (error) {
    await handle.close()
    await unlink(file).catch(() => {})
    throw error
  }
  await handle.close()
  cache.set(id, { id, time, width, height })
  retained()
}
