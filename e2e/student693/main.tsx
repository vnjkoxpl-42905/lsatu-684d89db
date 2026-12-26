import {StudentReportBoundary} from '@/components/student693/StudentReportBoundary'
import {ResultsFixture} from './ResultsFixture'
import React from 'react'
import {createRoot} from 'react-dom/client'
import {BrowserRouter,Route,Routes,Navigate,useNavigate,useLocation} from 'react-router-dom'
import {QueryClient,QueryClientProvider} from '@tanstack/react-query'
import {ThemeProvider} from '@/contexts/ThemeContext'
import {UserSettingsProvider} from '@/contexts/UserSettingsContext'
import {ReviewViewMemoryProvider} from '@/contexts/ReviewViewMemoryContext'
import {QuestionBankProvider} from '@/contexts/QuestionBankContext'
import {TooltipProvider} from '@/components/ui/tooltip'
import ClassroomLayout from '@/components/classroom/shell/ClassroomLayout'
import {ClassroomHomeView} from '@/components/classroom/home/ClassroomHomeView'
import {StudentDestination} from '@/pages/StudentDestination'
import {ConversationView} from '@/components/inbox/ConversationView'
import {thread,user,mode} from './mocks'
import {studentDesignEnabled} from '@/components/student693/rollout'
const enabled=studentDesignEnabled(user,mode)
import Hub from '@/pages/AcademyMainhub'
import Work from '@/pages/MyWorkPage'
import Notes from '@/pages/MyWorkNotesPage'
import Schedule from '@/pages/Schedule'
import Analytics from '@/pages/MyAnalytics'
import Account from '@/components/classroom/AccountView'
import {model,SampleDockChat} from './sample'
import '@/index.css'
import '@/components/classroom/home/home.css'
import '@/components/classroom/home/student-home-prototype.css'

function Home(){
 const navigate=useNavigate()
 return <ClassroomHomeView model={{...model,displayName:user.user_metadata.display_name}} loading={false} actorId={user.id} onOpen={navigate} previewChat={<SampleDockChat/>}/>
}
function Handoff(){
 const loc=useLocation()
 return <div data-handoff={loc.pathname}>Local preview · {loc.pathname} · {loc.state?.config?.selectedQids?.length??0} selected</div>
}
const qc=new QueryClient({defaultOptions:{queries:{retry:false}}})
createRoot(document.getElementById('root')!).render(
 <QueryClientProvider client={qc}><BrowserRouter><ThemeProvider><UserSettingsProvider><ReviewViewMemoryProvider><TooltipProvider><QuestionBankProvider>
  <Routes><Route element={<ClassroomLayout key={user.id} studentRedesign={enabled}/>}>
    <Route path="/classroom" element={<Home/>}/>
    <Route path="/practice" element={<StudentDestination destination="practice"/>}><Route path="drills" element={<Hub/>}/></Route>
    <Route path="/my-work" element={<StudentDestination destination="my-work"/>}>
      <Route path="to-do" element={<Work completed={false}/>}/><Route path="completed" element={<Work completed/>}/><Route path="notes" element={<Notes/>}/>
    </Route>
    <Route path="/inbox" element={<ConversationView conversation={thread} layout="stage"/>}/>
    <Route path="/review" element={<StudentDestination destination="review"/>}><Route path="analytics" element={<Analytics/>}/></Route>
    <Route path="/schedule" element={<Schedule/>}/>
    <Route path="/classroom/account" element={<Account/>}/>
    </Route>
    {['results','section','blind'].map(kind=><Route key={kind} path={'/sample/'+kind} element={<StudentReportBoundary key={user.id} enabled={enabled}><ResultsFixture kind={kind}/></StudentReportBoundary>}/>)}
    <Route path="/" element={<Navigate to="/classroom" replace/>}/>
    <Route path="*" element={<Handoff/>}/>
  </Routes>
 </QuestionBankProvider></TooltipProvider></ReviewViewMemoryProvider></UserSettingsProvider></ThemeProvider></BrowserRouter></QueryClientProvider>
)