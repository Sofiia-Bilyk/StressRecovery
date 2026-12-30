import {launchBand} from './scripts/launchBand.mjs'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  optimizeDeps: { include: ['onnxruntime-web/webgpu'] },
  worker: { format: 'es' },
  plugins: [
    {
      name:'local-neural-band',
      configureServer(server){server.middlewares.use(launchBand)},
      configurePreviewServer(server){server.middlewares.use(launchBand)},
    },
    react(),
    tailwindcss(),
  ],
})
