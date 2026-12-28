import './app-loading.css'
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { hasStoredSession } from '@/lib/storedSession'

/** Same mark, size and place as #boot-fallback in index.html, so the handover from the page to the app does not show. */
function Mark() {
  return <svg className="app-loading-mark" viewBox="0 0 48 48" fill="currentColor" aria-hidden="true">
    <path d="M2 5h20v1.5c-4.4.9-5.9 2.2-5.9 6.9v13.8c0 7.53 3.58 11.68 10.32 11.68 6.35 0 10.52-4.13 10.52-11.68V17.12c0-7.65-1.6-9.52-8.14-10.62V5H46v1.5c-4.46 1.2-5.94 3.08-5.94 10.62V27.2c0 10.39-5.84 16.04-15.63 16.04C13.7 43.24 7.75 37.5 7.75 27.2V13.4c0-4.7-1.38-6-5.75-6.9Z"/>
  </svg>
}

// Several gates run one after another and each mounts its own copy. The wait is one wait to the person
// watching, so a copy that follows another carries on from where it was instead of starting again.
let began = 0
let left = performance.now()
let showing = 0
const sameWait = 700
const slowAfter = 8000

function useWait() {
  const [elapsed] = useState(() => {
    const now = performance.now()
    if (!showing && now - left > sameWait) began = now
    return now - began
  })
  const [slow, setSlow] = useState(elapsed >= slowAfter)
  useEffect(() => {
    showing++
    return () => { showing--; left = performance.now() }
  }, [])
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), Math.max(0, slowAfter - elapsed))
    return () => window.clearTimeout(timer)
  }, [elapsed])
  return { elapsed, slow }
}

/** Dark behind the entry page, the workspace colour once an account is known. */
function useGround() {
  const { user, authReady } = useAuth()
  return (authReady ? user : hasStoredSession()) ? 'workspace' : 'entry'
}

/** The one screen shown while the app finds out who is here and what they can open. */
export default function AppLoading({ label = 'Loading' }: { label?: string }) {
  const { elapsed, slow } = useWait()
  return <div className="app-loading" data-app-loading data-ground={useGround()} style={{ '--waited': `${-elapsed}ms` } as CSSProperties}>
    <Mark/>
    <span className="app-loading-line" aria-hidden="true"/>
    <p role="status" className={slow ? 'app-loading-slow' : 'sr-only'}>{slow ? 'This is taking longer than usual.' : label}</p>
    {slow && <button type="button" onClick={() => window.location.reload()}>Reload</button>}
  </div>
}

/** The same screen when the wait ended without an answer, or the account cannot go further. */
export function AppNotice({ title, alert, children }: { title: string; alert?: boolean; children?: ReactNode }) {
  return <main className="app-loading app-notice" data-ground={useGround()}>
    <Mark/>
    {alert ? <p className="app-notice-title" role="alert">{title}</p> : <h1 className="app-notice-title">{title}</h1>}
    {children}
  </main>
}
