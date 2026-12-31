import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react-swc'
import path from 'node:path'
import fs from 'node:fs'
// Local mockup of Live Session. Sample questions only; the production client is never imported.
const app = path.resolve(__dirname, '../..')
const stub = path.resolve(__dirname, 'stub.ts')
/** Puts the script, styles and fonts into one HTML file that opens with a double-click. */
const oneFile = (): Plugin => ({
  name: 'one-file', enforce: 'post',
  generateBundle(_o, bundle) {
    const html = Object.values(bundle).find((f) => f.fileName.endsWith('.html')) as { source: string; fileName: string }
    let js = '', css = ''
    for (const [k, f] of Object.entries(bundle)) {
      if (f.type === 'chunk') { js += f.code.replace(/__VITE_PRELOAD__/g, 'void 0'); delete bundle[k] }
      else if (k.endsWith('.css')) { css += f.source; delete bundle[k] }
    }
    html.source = html.source.replace(/<script type="module"[^>]*><\/script>/g, '').replace(/<link rel="(stylesheet|modulepreload)"[^>]*>/g, '')
      .replace('</head>', () => `<style>${css}</style></head>`)
      .replace('</body>', () => `<script type="module">${js.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--')}</script></body>`)
  },
})
/** LINES=1 builds the line break check in lines/ instead. */
const lines = !!process.env.LINES
export default defineConfig({
  root: lines ? path.join(__dirname, 'lines') : __dirname, base: './', publicDir: false, envFile: false as never,
  cacheDir: path.join(app, lines ? 'e2e/live-session/.vite-lines' : 'e2e/live-session/.vite'),
  plugins: [react(), oneFile()],
  css: { postcss: app },
  define: { 'process.env.IS_PREACT': '"false"' },
  resolve: { alias: [
    { find: '@/integrations/supabase/client', replacement: stub },
    { find: '@excalidraw/mermaid-to-excalidraw', replacement: stub },
    { find: '@', replacement: path.resolve(app, 'src') },
  ], dedupe: ['react', 'react-dom'] },
  build: { outDir: path.join(app, lines ? 'e2e/live-session/dist/lines' : 'e2e/live-session/dist'), emptyOutDir: true, assetsInlineLimit: 1e9, cssCodeSplit: false, modulePreload: false, chunkSizeWarningLimit: 1e5,
    rollupOptions: { output: { inlineDynamicImports: true } } },
})
