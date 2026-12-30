import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react-swc'
import path from 'node:path'
import { realpathSync } from 'node:fs'
const port=Number(process.env.LSATU_PREVIEW_PORT || 60708)
const app=path.resolve(__dirname,'../..')
const mocks=path.resolve(__dirname,'mocks.tsx')
export default defineConfig({root:__dirname,cacheDir:path.join(app,'node_modules','.vite-preview-'+port), publicDir:path.join(app,'public'), envFile:false,plugins:[react()],
  server:{host:'127.0.0.1',port,strictPort:true,fs:{allow:[app,realpathSync(path.join(app,"node_modules"))]},headers:{'Content-Security-Policy':`default-src 'self' blob: data:; connect-src 'self' ws://127.0.0.1:${port}; script-src 'self' 'unsafe-inline' blob:; style-src 'self' 'unsafe-inline'; form-action 'none'`}},
  resolve:{alias:[
    ...['contexts/AuthContext','hooks/useUserPermissions','hooks/useAssignedTodoFeed','hooks/useInbox','hooks/useHubStudents','hooks/useReadingCenterAccess','hooks/useUnreadMessageCount','hooks/useNotifications','hooks/usePracticeRating','hooks/useTypingIndicator','contexts/OrbitalActiveContext','integrations/supabase/client','lib/practiceSectionAttempts'].map(p=>({find:'@/'+p,replacement:mocks})),
    {find:'@',replacement:path.resolve(app,'src')}
  ],dedupe:['react','react-dom']}
})