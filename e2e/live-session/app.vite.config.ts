import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react-swc'
import path from 'node:path'
import { liveStudentDataPlugin } from '../../scripts/live-student-data-vite'
// The app, pointed at the local backend. SMALL=1 builds only the live pages. Leaves out the plugin that rewrites supabase/functions/mcp.
const app = path.resolve(__dirname, '../..'), small = !!process.env.SMALL
export default defineConfig({
  root: small ? path.join(__dirname, 'small') : app, publicDir: path.join(app, 'public'), envDir: __dirname,
  cacheDir: path.join(__dirname, '.vite-app'), plugins: [react(), liveStudentDataPlugin(app)], css: { postcss: app },
  define: { __BUILD_SHA__: '"local"', __BUILD_TIME__: '"local"' },
  resolve: { alias: { '@': path.join(app, 'src') }, dedupe: ['react', 'react-dom'] },
  build: { outDir: path.join(__dirname, small ? '.small' : '.app'), emptyOutDir: true, minify: false, reportCompressedSize: false },
  preview: { host: '127.0.0.1', port: small ? 5198 : 5199, strictPort: true },
})
