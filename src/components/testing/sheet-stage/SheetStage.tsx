import { useEffect, useRef, useState } from 'react'
import type { StageState, startStage } from './stageDriver'

const FONT_WAIT = 1500

/**
 * The glass answer sheets behind the Practice Exams choices. Decoration only: every word and control is in the page.
 * The scene loads after the page, and a browser without WebGL gets still pictures of the same objects.
 */
export function SheetStage({ open, lit, sheets, blank }: StageState) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const driver = useRef<ReturnType<typeof startStage> | null>(null)
  const state = useRef<StageState>({ open, lit, sheets, blank })
  const [still, setStill] = useState(false)

  useEffect(() => {
    const element = canvas.current, stage = element?.parentElement
    if (!element || !stage) return
    if (!('WebGL2RenderingContext' in window)) { setStill(true); return }
    let gone = false
    const fonts = Promise.all([document.fonts?.load('400 40px News693'), document.fonts?.load('500 20px Inter693')]).catch(() => null)
    Promise.all([import('./stageDriver'), Promise.race([fonts, new Promise(done => setTimeout(done, FONT_WAIT))])])
      .then(([module]) => {
        if (gone) return
        driver.current = module.startStage(element, stage, () => setStill(true))
        driver.current.update(state.current)
      })
      .catch(() => { if (!gone) setStill(true) })
    return () => { gone = true; driver.current?.dispose(); driver.current = null }
  }, [])

  useEffect(() => {
    state.current = { open, lit, sheets, blank }
    driver.current?.update(state.current)
  }, [open, lit, sheets, blank])

  return <canvas ref={canvas} className="exam-stage-canvas" aria-hidden="true" data-still={still || undefined}/>
}
