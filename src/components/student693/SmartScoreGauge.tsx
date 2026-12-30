import './score.css'
import { useEffect, useRef } from 'react'
import { Tip } from './Tip'
import { useAuth } from '@/contexts/AuthContext'
import { useSmartScore, type SmartArea } from '@/components/drill/SmartDrillProgress'
import { dialParts, drawDial } from './scoreDial'

/** Where each dial last stood, so a student coming back from a drill sees only the section they worked on move. */
const lastShown = new Map<string, number>()

/** One section's Smart score: the number, and a moon that has gone that far round its orbit. */
export function SmartScoreGauge({ area }: { area: SmartArea }) {
  const score = useSmartScore(area)
  const { user } = useAuth()
  const place = `${area}:${user?.id ?? ''}`
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const dial = canvas.current
    if (!dial) return
    let frame = 0
    let resize: ResizeObserver | undefined
    let left = false
    dialParts(area).then(parts => {
      if (left) return
      const from = lastShown.get(place) ?? 0
      let shown = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? score : from
      const draw = (value: number) => { shown = value; lastShown.set(place, value); drawDial(dial, parts, value) }
      // The dial changes size with the layout. This also makes the first drawing.
      resize = new ResizeObserver(() => draw(shown))
      resize.observe(dial)
      if (shown === score) return
      let start = 0
      const step = (now: number) => {
        start ||= now
        const t = Math.min(1, Math.max(0, now - start - 150) / (from ? 650 : 1100))
        draw(from + (score - from) * (1 - (1 - t) ** 4))
        if (t < 1) frame = requestAnimationFrame(step)
      }
      frame = requestAnimationFrame(step)
    }).catch(() => { /* The number and its section still show without the ring. */ })
    return () => { left = true; cancelAnimationFrame(frame); resize?.disconnect() }
  }, [area, place, score])

  return <Tip label={`${area} Smart score`} detail={`Moves up or down 10 with each ${area} Smart Drill answer`} side="bottom">
    <div className="s-score" data-area={area} role="img" aria-label={`${area} Smart score: ${score} out of 100`}>
      <canvas ref={canvas} aria-hidden="true"/>
      <strong aria-hidden="true">{score}</strong>
      <span aria-hidden="true">{area}</span>
    </div>
  </Tip>
}
