import { build } from 'esbuild'
import { copyFileSync, mkdirSync } from 'node:fs'
import { buildIcons } from './icons.mjs'
import { buildMacOcr } from './ocr.mjs'

mkdirSync('dist', { recursive: true })
for (const file of ['lake.svg', 'logo.svg']) copyFileSync('assets/' + file, 'dist/' + file)
copyFileSync('src/renderer/index.html', 'dist/index.html')
const common = { bundle: true, logLevel: 'info', target: 'es2023', legalComments: 'eof' }
await Promise.all([
  build({
    ...common,
    entryPoints: { main: 'src/main/main.ts', preload: 'src/main/preload.ts' },
    platform: 'node',
    external: ['electron'],
    outdir: 'dist',
    outExtension: { '.js': '.cjs' },
  }),
  build({
    ...common,
    entryPoints: ['src/renderer/index.tsx'],
    outfile: 'dist/app.js',
    platform: 'browser',
    external: ['lake.svg'],
    jsx: 'automatic',
    minify: true,
    define: { 'process.env.NODE_ENV': '"production"' },
  }),
])

buildIcons()
if (process.platform === 'darwin') buildMacOcr()
