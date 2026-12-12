import { clipboard, ClipboardItem, type NativeImage } from 'electron'
import { decode } from './capture'

export function copyImage(image: NativeImage) {
  const bytes = Uint8Array.from(image.toPNG())
  return clipboard.write([new ClipboardItem({ 'image/png': new Blob([bytes], { type: 'image/png' }) })])
}

export async function pasteContent(allowText: boolean) {
  const items = await clipboard.read()
  for (const item of items) {
    if (item.types.includes('image/png')) {
      const blob = await item.getType('image/png')
      return decode(new Uint8Array(await blob.arrayBuffer()))
    }
  }
  if (allowText) {
    const item = items.find((i) => i.types.includes('text/plain'))
    if (item) {
      const value = await (await item.getType('text/plain')).text()
      if (value.trim()) return value
    }
    throw Error('请先复制图片或文字')
  }
  throw Error('剪贴板中没有图片，请先复制一张图片')
}
