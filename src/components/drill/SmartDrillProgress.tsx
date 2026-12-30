import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import type { RcDrillConfig } from '@/features/rc/lib/rcTypes'

const initialScore = 50
const scoreEvent = 'lsatu:smart-score'
/** LR and RC each keep their own score. */
export type SmartArea = 'LR' | 'RC'
type Score = { points: number; recent: string[] }
const volatileScores = new Map<string, Score>()
const scoreKey = (actor: string, area: SmartArea) => `lsatu.smart-score.v2.${area}.${actor}`
const sharedKey = (actor: string) => 'lsatu.smart-score.v1.' + actor

function savedScore(key: string): Score | null {
  try {
    const stored = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (Number.isInteger(stored?.points) && stored.points >= 0 && stored.points <= 100 &&
      Array.isArray(stored.recent)) return stored
  } catch { /* Storage can be unavailable in private browsing. */ }
  return null
}

function readScore(actor: string, area: SmartArea): Score {
  const key = scoreKey(actor, area)
  const own = volatileScores.get(key) ?? savedScore(key)
  if (own) return own
  // Both sections used to move one shared score. A section that helped move it starts from there, so no one loses
  // points they earned. A section with no answers in it starts fresh. The shared score is read, never changed.
  const shared = savedScore(sharedKey(actor))
  const prefix = area.toLowerCase() + ':'
  if (shared?.recent.some(attempt => String(attempt).startsWith(prefix))) return shared
  return { points: initialScore, recent: [] }
}

// Only a successful Smart Drill submission calls this. Rendering and resume never award points.
export function scoreSmartAnswer(actor: string, area: SmartArea, attempt: string, correct: boolean) {
  const key = scoreKey(actor, area)
  const apply = () => {
    const score = readScore(actor, area)
    if (score.recent.includes(attempt)) return
    const next = {
      points: Math.min(100, Math.max(0, score.points + (correct ? 10 : -10))),
      recent: [...score.recent.slice(-199), attempt],
    }
    try {
      localStorage.setItem(key, JSON.stringify(next))
      volatileScores.delete(key)
    } catch { volatileScores.set(key, next) }
    window.dispatchEvent(new Event(scoreEvent))
  }
  if (navigator.locks) void navigator.locks.request(key, apply).catch(apply)
  else apply()
}

function subscribe(update: () => void) {
  window.addEventListener(scoreEvent, update)
  window.addEventListener('storage', update)
  return () => {
    window.removeEventListener(scoreEvent, update)
    window.removeEventListener('storage', update)
  }
}

export function useSmartScore(area: SmartArea) {
  const { user } = useAuth()
  return useSyncExternalStore(subscribe, () => user ? readScore(user.id, area).points : initialScore)
}

export function isSmartPassage(config: RcDrillConfig) {
  return config.smartDrill === true && config.source === 'adaptive' && config.reveal === 'per_question'
    && !config.assignmentOrigin && !config.timedSectionSittingId && !config.practiceTestRunId
}

export function SmartDrillProgress({ area }: { area: SmartArea }) {
  const xp = useSmartScore(area)
  const previous = useRef(xp)
  const [change, setChange] = useState(0)
  useEffect(() => {
    const delta = xp - previous.current
    previous.current = xp
    setChange(delta)
    if (!delta) return
    const timer = window.setTimeout(() => setChange(0), 2400)
    return () => window.clearTimeout(timer)
  }, [xp])

  return (
    <div role="status" aria-live="polite" aria-atomic="true"
      className="flex items-center justify-center gap-2 self-center mx-auto h-8 text-sm tabular-nums text-slate-600">
      <span>{area} Smart score</span>
      <strong className="text-slate-950">{xp}/100</strong>
      {change !== 0 && <span key={xp} className={`rounded-full px-2 py-0.5 font-semibold motion-safe:animate-in motion-safe:slide-in-from-bottom-1 ${change > 0 ? 'bg-emerald-100 text-emerald-900' : 'bg-red-100 text-red-900'}`}>
        {change > 0 ? '+' : ''}{change}
      </span>}
    </div>
  )
}
