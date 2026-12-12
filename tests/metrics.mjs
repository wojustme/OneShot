// The sampler runs in Electron's main process. Keep the timer and samples local
// to the handle so separate runs cannot overwrite one another's measurements.
export async function startWorkingSetSample(app, { intervalMs, types }) {
  const sampler = await app.evaluateHandle(
    ({ app }, { intervalMs, types }) => {
      const sample = () =>
        app.getAppMetrics().reduce((total, process) => {
          if (types && !types.includes(process.type)) return total
          return total + process.memory.workingSetSize
        }, 0)
      const initial = sample()
      let peak = initial
      const timer = setInterval(() => {
        peak = Math.max(peak, sample())
      }, intervalMs)
      timer.unref()
      return () => {
        clearInterval(timer)
        return Math.round((peak - initial) / 1024)
      }
    },
    { intervalMs, types },
  )
  return async function stopAndReadMiB() {
    try {
      return await sampler.evaluate((stop) => stop())
    } finally {
      await sampler.dispose()
    }
  }
}

export function median(values) {
  const sorted = values.toSorted((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}
