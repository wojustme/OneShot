import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { VideoWriter } from '../src/main/video.ts'
import { videoChunkSize } from '../src/shared/model.ts'

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'oneshot-test-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const target = join(dir, 'output.webm')
  await writeFile(target, 'old')
  return { dir, target }
}

test('replace the destination only after the last complete chunk', async (t) => {
  const { dir, target } = await fixture(t)
  const writer = await VideoWriter.create(target, videoChunkSize + 2)
  assert.equal(await writer.write(Buffer.alloc(videoChunkSize, 7)), false)
  assert.equal(await readFile(target, 'utf8'), 'old')
  assert.equal(await writer.write(Uint8Array.of(2, 3)), true)
  await writer.abort()
  const file = await readFile(target)
  assert.equal(file.length, videoChunkSize + 2)
  assert.deepEqual([...file.subarray(-3)], [7, 2, 3])
  assert.deepEqual(await readdir(dir), ['output.webm'])
})

test('abort, empty, oversized and out-of-bounds chunks preserve the old file', async (t) => {
  const { dir, target } = await fixture(t)
  for (const chunk of [null, Buffer.alloc(0), Buffer.alloc(videoChunkSize + 1), Buffer.alloc(10)]) {
    const writer = await VideoWriter.create(target, chunk?.length > 10 ? videoChunkSize * 2 : 10)
    await writer.write(Uint8Array.of(1))
    if (chunk) await assert.rejects(writer.write(chunk))
    else await writer.abort()
    await assert.rejects(writer.write(Uint8Array.of(3)))
    assert.deepEqual(await readdir(dir), ['output.webm'])
    assert.equal(await readFile(target, 'utf8'), 'old')
  }
})
