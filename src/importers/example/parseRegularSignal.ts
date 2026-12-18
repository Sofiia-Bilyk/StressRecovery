import type { Signal } from '../../types/signal'
import { validateSignal } from '../../validation/validateSignal'

const signalUnits = {
  HR: 'bpm',
  EDA: 'µS',
  BVP: 'a.u.',
  TEMP: '°C',
} as const

type RegularSignalType = keyof typeof signalUnits

interface ParseSignalOptions {
  csv: string
  type: RegularSignalType
  sessionId: string
  sessionStartSeconds: number
}

export function parseRegularSignal({
  csv,
  type,
  sessionId,
  sessionStartSeconds,
}: ParseSignalOptions) {
  const lines = csv.split(/\r?\n/)

  if (lines.at(-1) === '') {
    lines.pop()
  }

  if (lines.length < 3) {
    throw new Error(`${type}: incomplete recording.`)
  }

  const startSeconds = Number(lines[0])
  const samplingRateHz = Number(lines[1])

  if (!lines[0].trim() || !Number.isFinite(startSeconds)) {
    throw new Error(`${type}: invalid start timestamp.`)
  }

  if (!Number.isFinite(samplingRateHz) || samplingRateHz <= 0) {
    throw new Error(`${type}: invalid sampling frequency.`)
  }

  const offsetMs =
    (startSeconds - sessionStartSeconds) * 1000

  const values = lines.slice(2).map((line) => {
    const value = line.trim()

    return value === '' ? null : Number(value)
  })

  const timestampsMs = values.map(
    (_, index) => offsetMs + (index * 1000) / samplingRateHz
  )

  const signal: Signal = {
    id: crypto.randomUUID(),
    sessionId,
    type,
    method: 'wearable',
    deviceName: 'Example recording',
    samplingRateHz,
    timestampsMs,
    isProcessed: false,

    channels: [
      {
        id: crypto.randomUUID(),
        name: type,
        unit: signalUnits[type],
        values,
      },
    ],
  }

  const validation = validateSignal(signal)

  if (!validation.isValid) {
    throw new Error(validation.errors.join('\n'))
  }

  return {
    signal,
    warnings: validation.warnings,
  }
}
