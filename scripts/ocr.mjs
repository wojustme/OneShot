import { execFileSync } from 'node:child_process'
import { existsSync, statSync, rmSync } from 'node:fs'

export function buildMacOcr() {
  const source = 'native/ocr.swift'
  const binary = 'dist/ocr-mac'
  if (
    !existsSync(binary) ||
    statSync(binary).mtimeMs < Math.max(statSync(source).mtimeMs, statSync(import.meta.filename).mtimeMs)
  ) {
    const slices = ['arm64', 'x86_64'].map((arch) => {
      const path = binary + '-' + arch
      execFileSync('xcrun', ['swiftc', '-O', '-target', arch + '-apple-macos12.0', source, '-o', path], {
        stdio: 'inherit',
      })
      return path
    })
    execFileSync('xcrun', ['lipo', '-create', ...slices, '-output', binary])
    for (const path of slices) rmSync(path)
  }
}
