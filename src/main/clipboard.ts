import { clipboard, ClipboardItem } from 'electron'
import { picture, type Picture } from './image'

export function copyImage({ png: bytes }: Picture) {
  return clipboard.write([new ClipboardItem({ 'image/png': new Blob([bytes], { type: 'image/png' }) })])
}

export async function pasteContent(allowText: boolean) {
  const items = await clipboard.read()
  for (const item of items) {
    if (item.types.includes('image/png')) {
      const blob = await item.getType('image/png')
      return picture(new Uint8Array(await blob.arrayBuffer()))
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
