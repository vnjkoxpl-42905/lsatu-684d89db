// Only the live pages, with the app's own sign-in, guard and styles. Builds in seconds; session.mjs also runs on the full app.
import * as React from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom'
import '@/index.css'
import ProtectedRoute from '@/components/ProtectedRoute'
import { AuthProvider, useAuth } from '@/contexts/AuthContext'
import { QuestionBankProvider } from '@/contexts/QuestionBankContext'
import { ThemeProvider } from '@/contexts/ThemeContext'
import { canGoLive } from '@/features/live/gate'
import JoinBar from '@/features/live/JoinBar'
const StudentLive = React.lazy(() => import('@/features/live/StudentLive'))
const TeacherLive = React.lazy(() => import('@/features/live/TeacherLive'))
const DossierLive = React.lazy(() => import('@/features/live/DossierLive'))
const TeacherSmartboard = React.lazy(() => import('@/pages/teacher/TeacherSmartboard'))
const Join = () => { const { user } = useAuth(), { pathname } = useLocation(); return pathname !== '/live' && canGoLive(user?.id) ? <JoinBar userId={user!.id} /> : null }
const Student = () => { const { user } = useAuth(); return canGoLive(user?.id) ? <StudentLive /> : <p className="live-page live-still">Live Session is not available for this account.</p> }
createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={new QueryClient()}><ThemeProvider><AuthProvider><BrowserRouter><Join /><Routes>
    <Route path="/live" element={<ProtectedRoute allowSignedIn><React.Suspense fallback={null}><Student /></React.Suspense></ProtectedRoute>} />
    <Route path="/teacher/live/:studentId" element={<ProtectedRoute requireAdmin><React.Suspense fallback={null}><QuestionBankProvider><TeacherLive /></QuestionBankProvider></React.Suspense></ProtectedRoute>} />
    <Route path="/teacher/students/:id/work" element={<React.Suspense fallback={null}><DossierLive studentId="10000000-0000-4000-8000-000000000002" name="Casey" /></React.Suspense>} />
    <Route path="/teacher/whiteboard" element={<ProtectedRoute requireAdmin><React.Suspense fallback={null}><TeacherSmartboard /></React.Suspense></ProtectedRoute>} />
    <Route path="*" element={<p style={{ padding: 90 }}>Another page of the app</p>} />
  </Routes></BrowserRouter></AuthProvider></ThemeProvider></QueryClientProvider>)
