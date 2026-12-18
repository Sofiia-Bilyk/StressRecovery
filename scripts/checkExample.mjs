import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'

// PhysioNet neuro-stress-resilience-hci/1.0.0/SHA256SUMS.txt
const hashes = {
  BVP: '906058a1707553b002a87f043ac2e448077a2872946bcf107999d5c31254cb31',
  EDA: 'e0a3878119c07551db9fab3ee0ed60dea7d8ae1a3ba72eb38031972762224650',
  HR: '3ca3d29524b194dc88c866a4b19f7ee07031c7e6da2cd88bd4adf72b339d202c',
  TEMP: '9d804de2f3fb0800def40fd4eeb9c7fa12c309ed6daf38925d805638f2be8f64',
  tags: '82b3c8ea73d2ad347d62d89fe571ffb419a3d4be11c5f41b6e7ffce4bcdd599a',
}
for (const [name, hash] of Object.entries(hashes)) {
  const file = await readFile('public/examples/physionet/p01/' + name + '.csv')
  if (createHash('sha256').update(file).digest('hex') !== hash)
    throw Error('Example mismatch for ' + name + '.csv. Run npm run prepare:example.')
}
