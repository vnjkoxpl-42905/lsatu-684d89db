import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react-swc'
import path from 'node:path'
const app=path.resolve(__dirname,'../..')
const mocks=path.resolve(__dirname,'mocks.tsx')
export default defineConfig({root:__dirname, publicDir:path.join(app,'public'), envFile:false,plugins:[react()],
  server:{host:'127.0.0.1',port:60708,strictPort:true,fs:{allow:[app]},headers:{'Content-Security-Policy':"default-src 'self' blob: data:; connect-src 'self' ws://127.0.0.1:60708; script-src 'self' 'unsafe-inline' blob:; style-src 'self' 'unsafe-inline'; form-action 'none'"}},
  resolve:{alias:[
    ...['contexts/AuthContext','hooks/useUserPermissions','hooks/useAssignedTodoFeed','hooks/useInbox','hooks/useReadingCenterAccess','hooks/useUnreadMessageCount','hooks/useNotifications','hooks/usePracticeRating','hooks/useTypingIndicator','contexts/OrbitalActiveContext','integrations/supabase/client'].map(p=>({find:'@/'+p,replacement:mocks})),
    {find:'@',replacement:path.resolve(app,'src')}
  ],dedupe:['react','react-dom']}
})