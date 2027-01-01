// Only the live pages, with the app's own sign-in, guard and styles. Builds in seconds; session.mjs also runs on the full app.
import * as React from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import '@/index.css'
import ProtectedRoute from '@/components/ProtectedRoute'
import { AuthProvider, useAuth } from '@/contexts/AuthContext'
import { QuestionBankProvider } from '@/contexts/QuestionBankContext'
import { ThemeProvider } from '@/contexts/ThemeContext'
import DossierLive from '@/features/live/DossierLive'
import { canGoLive } from '@/features/live/gate'
import JoinBar from '@/features/live/JoinBar'
import StudentLive from '@/features/live/StudentLive'
import TeacherLive from '@/features/live/TeacherLive'
import TeacherSmartboard from '@/pages/teacher/TeacherSmartboard'
const Join = () => { const { user } = useAuth(); return canGoLive(user?.id) ? <JoinBar userId={user!.id} /> : null }
createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={new QueryClient()}><ThemeProvider><AuthProvider><BrowserRouter><Join /><Routes>
    <Route path="/live" element={<ProtectedRoute allowSignedIn><QuestionBankProvider><StudentLive /></QuestionBankProvider></ProtectedRoute>} />
    <Route path="/teacher/live/:studentId" element={<ProtectedRoute requireAdmin><QuestionBankProvider><TeacherLive /></QuestionBankProvider></ProtectedRoute>} />
    <Route path="/teacher/students/:id/work" element={<DossierLive studentId="10000000-0000-4000-8000-000000000002" name="Casey" />} />
    <Route path="/teacher/whiteboard" element={<ProtectedRoute requireAdmin><TeacherSmartboard /></ProtectedRoute>} />
    <Route path="*" element={<p style={{ padding: 90 }}>Another page of the app</p>} />
  </Routes></BrowserRouter></AuthProvider></ThemeProvider></QueryClientProvider>)
