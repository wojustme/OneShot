import { Resvg } from '@resvg/resvg-js'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const png = (source, size) => new Resvg(source, { fitTo: { mode: 'width', value: size } }).render().asPng()

export function buildIcons() {
  const svg = readFileSync('assets/logo.svg', 'utf8')
  const tray = readFileSync('assets/tray.svg', 'utf8')
  writeFileSync('dist/trayTemplate.png', png(tray, 18))
  writeFileSync('dist/trayTemplate@2x.png', png(tray, 36))
  writeFileSync('dist/icon.png', png(svg, 512))
  writeWindowsIcon(svg)
  if (process.platform === 'darwin') writeMacIcon(svg)
}

function writeWindowsIcon(svg) {
  // A six-byte ICO header, one 16-byte entry per size, then the PNG images.
  const sizes = [16, 24, 32, 48, 64, 128, 256]
  const ico = Buffer.alloc(6 + sizes.length * 16)
  ico.writeUInt16LE(1, 2)
  ico.writeUInt16LE(sizes.length, 4)
  let offset = ico.length
  const layers = sizes.map((size, i) => {
    const data = png(svg, size)
    const start = 6 + 16 * i
    ico[start] = ico[start + 1] = size % 256
    ico.writeUInt16LE(1, start + 4)
    ico.writeUInt16LE(32, start + 6)
    ico.writeUInt32LE(data.length, start + 8)
    ico.writeUInt32LE(offset, start + 12)
    offset += data.length
    return data
  })
  writeFileSync('dist/icon.ico', Buffer.concat([ico, ...layers]))
}

function writeMacIcon(svg) {
  mkdirSync('dist/icon.iconset', { recursive: true })
  const padded = svg.replace('0 0 120 120', '-14 -14 148 148')
  for (const base of [16, 32, 128, 256, 512]) {
    for (const ratio of [1, 2]) {
      const path = 'dist/icon.iconset/icon_' + base + 'x' + base + (ratio === 2 ? '@2x' : '') + '.png'
      writeFileSync(path, png(padded, base * ratio))
    }
  }
  execFileSync('iconutil', ['-c', 'icns', 'dist/icon.iconset'])
}
