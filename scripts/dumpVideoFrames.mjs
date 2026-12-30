// Run BaseLine's own face tracker and patch sampler over recorded videos,
// frame by frame, and save the per-frame engine input as JSON. The engine can
// then be evaluated offline on real recordings with identical code.
// Usage: node scripts/dumpVideoFrames.mjs <video folder> <output folder>
// Videos and dumps stay on this computer. Dumps contain colour averages and
// face position, not images.
import {chromium} from '@playwright/test'
import {createServer} from 'vite'
import {readdir, readFile, writeFile, mkdir} from 'node:fs/promises'
import {join, basename, extname} from 'node:path'

// Optional third argument: JSON overrides for patchGeometry in regions.ts.
const [folder, out, geometry = '{}'] = process.argv.slice(2)
if (!folder || !out) throw Error('Usage: node scripts/dumpVideoFrames.mjs <video folder> <output folder>')
await mkdir(out, {recursive: true})
const videos = (await readdir(folder)).filter(f => /\.(mp4|mov|webm)$/i.test(f)).sort()
const server = await createServer({server: {host: '127.0.0.1', port: 5199}, logLevel: 'error'})
await server.listen()
const browser = await chromium.launch({channel: 'chrome'})
try {
  const page = await browser.newPage()
  page.on('pageerror', e => console.error('page error', e.message))
  await page.route('**/__video/**', async route => {
    const name = decodeURIComponent(new URL(route.request().url()).pathname.split('/').pop())
    await route.fulfill({body: await readFile(join(folder, name)), contentType: 'video/mp4'})
  })
  await page.goto(server.resolvedUrls.local[0])
  for (const name of videos) {
    const result = await page.evaluate(async ([src, geometry]) => {
      const {detector} = await import('/src/webcam/face.ts')
      const {Tracker} = await import('/src/webcam/v2/engine/tracking.ts')
      const {patchGeometry} = await import('/src/webcam/v2/engine/regions.ts')
      Object.assign(patchGeometry, JSON.parse(geometry))
      const video = document.createElement('video')
      video.muted = true
      video.src = src
      await new Promise((ok, fail) => { video.onloadeddata = ok; video.onerror = () => fail(Error('decode')) })
      const model = await detector()
      const tracker = new Tracker()
      // Play slowly so every frame is presented, and sample each one at its
      // media timestamp. Seeking alone does not refresh the drawable frame.
      const frames = []
      let snapshot = ''
      await new Promise(ok => {
        const step = (_, meta) => {
          const last = frames.at(-1)
          if (!last || meta.mediaTime > last.t) {
            const {frame, overlay} = tracker.sample(video, model, meta.mediaTime)
            frames.push(frame)
            // Save one frame with the sampled patches outlined, for inspection.
            if (!snapshot && meta.mediaTime > 3 && overlay.polys.length) {
              const c = document.createElement('canvas')
              c.width = video.videoWidth
              c.height = video.videoHeight
              const x = c.getContext('2d')
              x.drawImage(video, 0, 0)
              x.strokeStyle = '#0f0'
              x.lineWidth = 2
              for (const poly of overlay.polys) {
                x.beginPath()
                poly.forEach(([u, v], i) => (i ? x.lineTo : x.moveTo).call(x, u * c.width, v * c.height))
                x.closePath()
                x.stroke()
              }
              snapshot = c.toDataURL('image/jpeg', 0.8)
            }
          }
          if (!video.ended) video.requestVideoFrameCallback(step)
        }
        video.onended = ok
        video.requestVideoFrameCallback(step)
        video.playbackRate = 0.2
        video.play()
      })
      model.close()
      const fps = (frames.length - 1) / (frames.at(-1).t - frames[0].t)
      return {fps, width: video.videoWidth, height: video.videoHeight, frames, snapshot}
    }, ['/__video/' + encodeURIComponent(name), geometry])
    if (result.snapshot) await writeFile(join(out, basename(name, extname(name)) + '.jpg'), Buffer.from(result.snapshot.split(',')[1], 'base64'))
    delete result.snapshot
    const file = join(out, basename(name, extname(name)) + '.json')
    await writeFile(file, JSON.stringify(result))
    const usable = result.frames.filter(f => !f.reason).length
    console.log(name, result.width + 'x' + result.height, result.fps.toFixed(2), 'fps', result.frames.length, 'frames,', usable, 'usable')
  }
} finally {
  await browser.close()
  await server.close()
}
