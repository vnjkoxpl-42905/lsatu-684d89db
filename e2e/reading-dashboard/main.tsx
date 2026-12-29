import React from 'react'
import {createRoot} from 'react-dom/client'
import {BrowserRouter,Route,Routes,useLocation} from 'react-router-dom'
import {QueryClient,QueryClientProvider} from '@tanstack/react-query'
import {AppShell} from '@/features/reading-center/components/AppShell'
import ReadingCenterHome from '@/features/reading-center/pages/ReadingCenterHome'
import ProfilePage from '@/features/reading-center/pages/ProfilePage'
// The app loads this sheet too, so the preview does: a class name shared with it once squashed the book.
import '@/features/activity-centre/components/section-launch.css'
import '@/index.css'
import '@/features/reading-center/reading-center.css'
const theme=new URLSearchParams(location.search).get('theme')??'light'
const Opened=()=>{const at=useLocation();return <p data-opened style={{padding:40}}>Opened {at.pathname}{at.hash}</p>}
createRoot(document.getElementById('root')!).render(<QueryClientProvider client={new QueryClient()}><BrowserRouter>
  <div id="reading-center-root" className="rc-root" data-rc-theme={theme}><Routes><Route element={<AppShell/>}><Route path="/reading-center" element={<ReadingCenterHome/>}/><Route path="/reading-center/profile" element={<ProfilePage/>}/><Route path="*" element={<Opened/>}/></Route></Routes></div>
</BrowserRouter></QueryClientProvider>)
