// Camera pulse methods measure colour changes of about 0.1 to 1 percent.
// Automatic exposure, white balance and focus keep adjusting by more than
// that, so once the image has settled we fix each control at its current
// value. Only controls the browser reports are changed, and never to a
// guessed value: a control without a readable setting stays automatic.
type Settings = MediaTrackSettings & {
  exposureMode?: string
  exposureTime?: number
  whiteBalanceMode?: string
  colorTemperature?: number
  focusMode?: string
  focusDistance?: number
}
type Capabilities = MediaTrackCapabilities & {
  exposureMode?: string[]
  whiteBalanceMode?: string[]
  focusMode?: string[]
}

const controls = [
  ['exposureMode', 'exposureTime'],
  ['whiteBalanceMode', 'colorTemperature'],
  ['focusMode', 'focusDistance'],
] as const

/** Returns the names of the controls that are now fixed. */
export async function lockCamera(track: MediaStreamTrack): Promise<string[]> {
  const capabilities = (track.getCapabilities?.() ?? {}) as Capabilities
  const settings = track.getSettings() as Settings
  const locked: string[] = []
  for (const [mode, value] of controls) {
    const current = settings[value]
    if (!capabilities[mode]?.includes('manual') || typeof current !== 'number') continue
    try {
      await track.applyConstraints({advanced: [{[mode]: 'manual', [value]: current} as MediaTrackConstraintSet]})
      if ((track.getSettings() as Settings)[mode] === 'manual') locked.push(mode.replace('Mode', ''))
    } catch {
      // Unsupported on this camera. The estimators still cope with drift.
    }
  }
  return locked
}

/** Let automatic exposure and white balance settle first, then lock. */
export function lockWhenSettled(track: MediaStreamTrack, delay: number, done: (locked: string[]) => void) {
  const timer = window.setTimeout(() => {
    if (track.readyState === 'live') void lockCamera(track).then(done, () => done([]))
  }, delay)
  return () => window.clearTimeout(timer)
}
