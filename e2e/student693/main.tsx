import {StudentReportBoundary} from '@/components/student693/StudentReportBoundary'
import RcResults from '@/features/rc/pages/RcResults'
import RcPlayer from '@/features/rc/pages/RcPlayer'
import SmartDrillFixture from './SmartDrillFixture'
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
import {Toaster} from '@/components/ui/sonner'
import ClassroomLayout from '@/components/classroom/shell/ClassroomLayout'
import {ClassroomHomeView} from '@/components/classroom/home/ClassroomHomeView'
import {StudentDestination} from '@/pages/StudentDestination'
import {ConversationView} from '@/components/inbox/ConversationView'
import {thread,user} from './mocks'
import TestingCentre from '@/pages/TestingCentre'
import {PracticeExamAttempts} from '@/pages/PracticeExamPages'
import Hub from '@/pages/AcademyMainhub'
import Work from '@/pages/MyWorkPage'
import Notes from '@/pages/MyWorkNotesPage'
import Courses from '@/pages/MyWorkCoursesPage'
import Schedule from '@/pages/Schedule'
import Analytics from '@/pages/MyAnalytics'
import ReviewQueuePage from '@/pages/ReviewQueuePage'
import ProgressPage from '@/components/analytics/ProgressPage'
import Account from '@/components/classroom/AccountView'
import {StudentTour} from '@/components/student693/StudentTour'
import {useUserPermissions} from '@/hooks/useUserPermissions'
import {model,SampleDockChat} from './sample'
import '@/index.css'
import '@/components/classroom/home/home.css'
import '@/components/classroom/home/student-home-prototype.css'

import Inbox from '@/pages/Inbox'
import StudentAnalyticsPage from '@/pages/teacher/StudentAnalyticsIndex'
import DeskTodaySurface from '@/pages/teacher/shell/DeskTodaySurface'
import TeacherHomePreview from '@/dev/TeacherHomePreview'
import TeacherWorkspaceShell from '@/pages/teacher/shell/TeacherWorkspaceShell'
import StudentDossier from '@/pages/teacher/students/StudentDossier'
import DossierOverview from '@/pages/teacher/students/DossierOverview'
import DossierNotes from '@/pages/teacher/students/DossierNotes'
import DossierSchedule from '@/pages/teacher/students/DossierSchedule'
import TeacherAssistant from '@/pages/teacher/TeacherAssistant'
import TeacherWeeklyPlans from '@/pages/teacher/TeacherWeeklyPlans'
import TeacherTemplates from '@/pages/teacher/TeacherTemplates'
import BootcampReferences from '@/pages/teacher/BootcampReferences'
const StudentHub=React.lazy(()=>import('@/pages/admin/StudentHub'))
const staff=new URLSearchParams(location.search).get('fixture')==='staff'
function Home(){
 const navigate=useNavigate()
 const permissions=useUserPermissions()
 if(staff) return <TeacherHomePreview onOpen={navigate}/>
 return <><ClassroomHomeView model={{...model,displayName:user.user_metadata.display_name}} loading={false} actorId={user.id} onOpen={navigate} previewChat={<SampleDockChat/>}/>
  <StudentTour access={{...permissions,readingCenterAssigned:!new URLSearchParams(location.search).has('noreading')}}/></>
}
function Handoff(){
 const loc=useLocation()
 if(loc.pathname==='/drill' && new URLSearchParams(loc.search).get('drill')==='smart-drill') return <SmartDrillFixture/>
 return <div data-handoff={loc.pathname}>Local preview · {loc.pathname} · {loc.state?.config?.selectedQids?.length??0} selected</div>
}
const qc=new QueryClient({defaultOptions:{queries:{retry:false}}})
createRoot(document.getElementById('root')!).render(
 <QueryClientProvider client={qc}><BrowserRouter><ThemeProvider><UserSettingsProvider><ReviewViewMemoryProvider><TooltipProvider><QuestionBankProvider>
  <Toaster/>
  <Routes><Route element={<ClassroomLayout key={user.id}/>}>
    {staff&&<Route path="/teacher" element={<TeacherWorkspaceShell/>}><Route path="today" element={<DeskTodaySurface/>}/><Route path="students/:studentId" element={<StudentDossier/>}><Route path="overview" element={<DossierOverview/>}/><Route path="notes" element={<DossierNotes/>}/><Route path="schedule" element={<DossierSchedule/>}/></Route><Route path="assistant" element={<TeacherAssistant/>}/><Route path="weekly-plans" element={<TeacherWeeklyPlans/>}/><Route path="templates" element={<TeacherTemplates/>}/><Route path="references" element={<BootcampReferences/>}/><Route path="*" element={<Handoff/>}/></Route>}
    <Route path="/classroom" element={<Home/>}/>
    <Route path="/practice" element={<StudentDestination destination="practice"/>}><Route path="drills" element={<Hub/>}/><Route path="exams" element={<TestingCentre/>}/><Route path="exams/attempts" element={<PracticeExamAttempts/>}/></Route>
    <Route path="/my-work" element={<StudentDestination destination="my-work"/>}>
      <Route path="to-do" element={<Work completed={false}/>}/><Route path="completed" element={<Work completed/>}/><Route path="notes" element={<Notes/>}/><Route path="courses" element={<Courses/>}/>
    </Route>
    {staff&&<Route path="/student-analytics/:studentId?" element={<StudentAnalyticsPage/>}/>}
    <Route path="/inbox/*" element={staff?<Inbox/>:<ConversationView conversation={thread} layout="stage"/>}/>
    <Route path="/review" element={<StudentDestination destination="review"/>}><Route path="analytics" element={<Analytics/>}/><Route path="to-review" element={<ReviewQueuePage/>}/><Route path="progress" element={<Navigate to="/review/strengths" replace/>}/><Route path="strengths" element={<ProgressPage view="overview"/>}/><Route path="history" element={<ProgressPage view="history"/>}/></Route>
    <Route path="/schedule" element={<Schedule/>}/>
    <Route path="/classroom/account" element={<Account/>}/>
    </Route>
    {staff&&<Route path="/admin/ta" element={<React.Suspense fallback={null}><StudentHub/></React.Suspense>}/>}<Route path="/rc/drill" element={<RcPlayer/>}/>
    <Route path="/rc/results/:sessionId" element={<StudentReportBoundary key={user.id}><RcResults/></StudentReportBoundary>}/>
    {['results','section','blind'].map(kind=><Route key={kind} path={'/sample/'+kind} element={<StudentReportBoundary key={user.id}><ResultsFixture kind={kind}/></StudentReportBoundary>}/>)}
    <Route path="/" element={<Navigate to="/classroom" replace/>}/>
    <Route path="*" element={<Handoff/>}/>
  </Routes>
 </QuestionBankProvider></TooltipProvider></ReviewViewMemoryProvider></UserSettingsProvider></ThemeProvider></BrowserRouter></QueryClientProvider>
)