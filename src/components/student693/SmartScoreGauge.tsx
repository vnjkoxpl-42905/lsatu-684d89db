import './score.css'
import type { CSSProperties } from 'react'
import { useSmartScore } from '@/components/drill/SmartDrillProgress'

/** The student's Smart score: the number, and a moon that has gone that far round it. The name is spoken, not shown. */
export function SmartScoreGauge() {
  const score = useSmartScore()
  return <div className="s-score" role="img" aria-label={`Smart score: ${score} out of 100`} style={{ '--score': score } as CSSProperties}>
    <i aria-hidden="true"/><i aria-hidden="true"/><i aria-hidden="true"/>
    <strong aria-hidden="true">{score}</strong>
  </div>
}
