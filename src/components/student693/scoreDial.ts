// The Smart score dials: a small dark world inside a machined ring, lit by the same low sun as the planet scene.
// The 3D parts are rendered once, by scripts/score-dials/bake.mjs. This moves the lit groove and the bead along the
// ring, through the same camera, so nothing has to be compiled or rendered while a student waits for the page.
import type { SmartArea } from '@/components/drill/SmartDrillProgress'

const files = import.meta.glob<string>('./assets/dials/*.webp', { eager: true, query: '?url', import: 'default' })
type Parts = { off: HTMLImageElement; lit: HTMLImageElement; bead: HTMLImageElement }
const loading = new Map<SmartArea, Promise<Parts>>()

function image(name: string) {
  return new Promise<HTMLImageElement>((done, failed) => {
    const picture = new Image()
    picture.onload = () => done(picture)
    picture.onerror = failed
    picture.src = files[`./assets/dials/${name}.webp`]
  })
}

/** The pictures of one dial. A failed load is tried again the next time the dial is needed. */
export function dialParts(area: SmartArea) {
  const saved = loading.get(area)
  if (saved) return saved
  const name = area.toLowerCase()
  const parts = Promise.all([image(name + '-off'), image(name + '-lit'), image(name + '-bead')])
    .then(([off, lit, bead]) => ({ off, lit, bead }))
  loading.set(area, parts)
  parts.catch(() => loading.delete(area))
  return parts
}

/** Where a point on the ring lands in the picture, from 0 to 1 each way. `turn` runs clockwise from the top. */
export function onDial(area: SmartArea, turn: number, radius = 0.885, height = 0.055) {
  const lean = area === 'LR' ? 0.29552 : -0.29552
  const x = Math.sin(turn * 2 * Math.PI) * radius
  const y = Math.cos(turn * 2 * Math.PI) * radius
  const up = 0.81388 * y + 0.58104 * height
  const near = 3.6 / (3.6 + 0.58104 * y - 0.81388 * height) / 1.13
  return { x: 0.5 + (0.95534 * x - lean * up) * near / 2, y: 0.5 - (lean * x + 0.95534 * up) * near / 2, near }
}

export function drawDial(to: HTMLCanvasElement, area: SmartArea, parts: Parts, score: number) {
  const size = Math.round(to.clientWidth * Math.min(3, Math.max(2, window.devicePixelRatio || 1)))
  const pen = to.getContext('2d')
  if (!size || !pen) return
  if (to.width !== size) to.width = to.height = size
  pen.clearRect(0, 0, size, size)
  pen.drawImage(parts.off, 0, 0, size, size)
  const turn = Math.min(1, Math.max(0, score / 100))
  if (turn > 0) {
    // The lit picture shows only along the part of the ring the score has reached.
    pen.save()
    pen.beginPath()
    const steps = Math.ceil(turn * 90)
    for (const [radius, back] of [[1.2, false], [0.6, true]] as const)
      for (let i = 0; i <= steps; i++) {
        const spot = onDial(area, turn * (back ? steps - i : i) / steps, radius, 0.04)
        pen.lineTo(spot.x * size, spot.y * size)
      }
    pen.clip()
    pen.drawImage(parts.lit, 0, 0, size, size)
    pen.restore()
  }
  const spot = onDial(area, turn)
  const bead = 0.125 * spot.near * size
  pen.save()
  pen.shadowColor = '#000c'
  pen.shadowBlur = size * 0.025
  pen.drawImage(parts.bead, spot.x * size - bead / 2, spot.y * size - bead / 2, bead, bead)
  pen.restore()
}
