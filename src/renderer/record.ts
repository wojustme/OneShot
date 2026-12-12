import { pixels } from '../shared/geometry'
import type { Init } from '../shared/model'
import { api } from './common'

export async function record(
  page: Extract<Init, { kind: 'session' }>,
  complete: (file: Blob) => void,
  fail: (e: Error) => void,
) {
  const source = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 24 }, audio: false })
  const video = document.createElement('video')
  video.muted = true
  video.srcObject = source
  let timer = 0
  let released = false
  let output: MediaStream | undefined
  function release() {
    if (released) return
    released = true
    clearInterval(timer)
    for (const track of [...source.getTracks(), ...(output?.getTracks() ?? [])]) track.stop()
    video.srcObject = null
    void api.recording(false)
  }
  try {
    await video.play()
    const crop = pixels(page.crop, { ...page.size, x: 0, y: 0 }, video.videoWidth, video.videoHeight)
    const canvas = document.createElement('canvas')
    canvas.width = crop.width - (crop.width % 2)
    canvas.height = crop.height - (crop.height % 2)
    const ctx = canvas.getContext('2d', { alpha: false })!
    // Keep the timer working while an overlapping control window is hidden.
    // Avoid recopying the same frame, with a low-rate heartbeat for static WebM duration.
    let frames = -1
    let lastPaint = 0
    const paint = () => {
      const current = video.getVideoPlaybackQuality().totalVideoFrames
      const now = performance.now()
      if (current > 0 && current === frames && now - lastPaint < 500) return
      ctx.drawImage(video, crop.x, crop.y, crop.width, crop.height, 0, 0, canvas.width, canvas.height)
      frames = current
      lastPaint = now
    }
    output = canvas.captureStream(24)
    const recorder = new MediaRecorder(output, { mimeType: 'video/webm;codecs=vp8', videoBitsPerSecond: 5e6 })
    const chunks: Blob[] = []
    let bytes = 0
    let failed = false
    const stop = () => {
      if (recorder.state !== 'inactive') recorder.stop()
    }
    source.getVideoTracks()[0].onended = stop
    recorder.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data)
      bytes += e.data.size
      if (bytes > 240 * 1024 * 1024) stop()
    }
    recorder.onerror = () => {
      failed = true
      release()
      fail(Error('录制中断，请重新录制'))
    }
    recorder.onstop = () => {
      release()
      if (failed) return
      if (bytes === 0) fail(Error('录屏为空，请重试'))
      else complete(new Blob(chunks, { type: 'video/webm' }))
    }
    await api.recording(true)
    await new Promise((resolve) => setTimeout(resolve, 280))
    paint()
    timer = window.setInterval(paint, 1000 / 24)
    recorder.start(1000)
    return stop
  } catch (e) {
    release()
    throw e
  }
}
