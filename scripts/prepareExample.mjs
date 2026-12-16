import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const baseUrl =
  'https://physionet.org/files/neuro-stress-resilience-hci/1.0.0/PPG/p01/'

const directory = 'public/examples/physionet/p01'

const files = [
  'HR.csv',
  'EDA.csv',
  'BVP.csv',
  'TEMP.csv',
  'tags.csv',
]

await mkdir(directory, { recursive: true })

for (const filename of files) {
  const response = await fetch(`${baseUrl}${filename}`)

  if (!response.ok) {
    throw new Error(
      `${filename}: download failed (${response.status})`
    )
  }

  const data = new Uint8Array(await response.arrayBuffer())

  await writeFile(join(directory, filename), data)

  console.log(`${filename}: ${data.length} bytes saved`)
}
