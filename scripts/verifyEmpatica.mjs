import assert from 'node:assert/strict'
import { createServer } from 'vite'

const baseUrl =
  'https://physionet.org/files/neuro-stress-resilience-hci/1.0.0/PPG/p01/'

const recordings = [
  { type: 'HR', rate: 1, count: 1921, offset: 10000 },
  { type: 'EDA', rate: 4, count: 7716, offset: 0 },
  { type: 'BVP', rate: 64, count: 123541, offset: 0 },
  { type: 'TEMP', rate: 4, count: 7712, offset: 0 },
]

const server = await createServer({
  server: {
    middlewareMode: true,
    hmr: false,
    watch: null,
  },
  optimizeDeps: {
    noDiscovery: true,
  },
})

try {
  const { parseRegularSignal } = await server.ssrLoadModule(
    '/src/importers/empatica/parseRegularSignal.ts'
  )

  for (const recording of recordings) {
    const { type, rate, count, offset } = recording

    const response = await fetch(`${baseUrl}${type}.csv`)

    if (!response.ok) {
      throw new Error(`${type}: HTTP ${response.status}`)
    }

    const csv = await response.text()

    const { signal, warnings } = parseRegularSignal({
      csv,
      type,
      sessionId: 'verification-p01',
      sessionStartSeconds: 1727363743,
    })

    assert.equal(signal.samplingRateHz, rate)
    assert.equal(signal.timestampsMs.length, count)
    assert.equal(signal.channels[0].values.length, count)
    assert.equal(signal.timestampsMs[0], offset)

    assert.equal(
      signal.timestampsMs.at(-1),
      offset + ((count - 1) * 1000) / rate
    )

    console.log(`${type}: ${count} samples verified`)

    if (warnings.length) {
      console.warn(warnings)
    }
  }
} finally {
  await server.close()
}
