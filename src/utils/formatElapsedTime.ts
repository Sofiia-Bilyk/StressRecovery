export function formatElapsedTime(milliseconds: number): string {
  const totalSeconds = Math.floor(milliseconds / 1000)

  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60

  return [
    minutes.toString().padStart(2, '0'),
    seconds.toString().padStart(2, '0'),
  ].join(':')
}

export function formatPreciseTime(milliseconds: number): string {
  const time = Math.round(milliseconds)

  const fraction = (time % 1000)
    .toString()
    .padStart(3, '0')

  return `${formatElapsedTime(time)}.${fraction}`
}
