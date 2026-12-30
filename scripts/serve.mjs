// Serve only files from the production output on loopback.
import {launchBand} from './launchBand.mjs'
import { createServer } from 'node:http'
import { readFile, readdir } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../dist/', import.meta.url))
async function inventory() {
  const files = new Map()
  for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue
    const path = join(entry.parentPath, entry.name)
    files.set('/' + relative(root, path).split(sep).join('/'), path)
  }
  return files
}
let files = await inventory()
const mime = {
  html: 'text/html; charset=utf-8',
  css: 'text/css',
  js: 'text/javascript',
  wasm: 'application/wasm',
  woff2: 'font/woff2',
  csv: 'text/csv',
  txt: 'text/plain',
  svg: 'image/svg+xml',
  png: 'image/png',
}
const port = Number(process.env.PORT || 4173)
const server = createServer(async (req, res) => {
  if(req.url==='/__band/launch')return launchBand(req,res)
  const key = req.url.split('?')[0]
  if (key === '/' || key === '/index.html') {
    try { files = await inventory() } catch { res.writeHead(503).end(); return }
  }
  const file = files.get(key === '/' ? '/index.html' : key)
  if (
    !file ||
    !['GET', 'HEAD'].includes(req.method) ||
    !['127.0.0.1:' + port, 'localhost:' + port].includes(req.headers.host)
  ) {
    res.writeHead(404).end()
    return
  }
  try {
    const body = await readFile(file)
    res.writeHead(200, {
      'Content-Type': mime[file.split('.').at(-1)] || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
      'Cache-Control': key.startsWith('/assets/')
        ? 'public,max-age=31536000,immutable'
        : 'no-store',
      'Referrer-Policy': 'no-referrer',
    })
    res.end(req.method === 'GET' ? body : undefined)
  } catch {
    res.writeHead(500).end()
  }
})
server.listen(port, '127.0.0.1', () => console.log('BaseLine ready at http://127.0.0.1:' + port))
