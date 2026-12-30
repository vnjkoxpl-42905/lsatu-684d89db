// The Smart score orbits: a hair-thin glass tube that fills with light as far as the score, and one small moon.
// The 3D parts are rendered once, by scripts/score-dials/orbit.py. This shows the lit part and moves the moon, so
// nothing has to be compiled or rendered while a student waits for the page.
import type { SmartArea } from '@/components/drill/SmartDrillProgress'

const files = import.meta.glob<string>('./assets/dials/*.webp', { eager: true, query: '?url', import: 'default' })
type Parts = { off: HTMLImageElement; lit: HTMLImageElement; moon: HTMLImageElement }
const loading = new Map<SmartArea, Promise<Parts>>()

/** The orbit's radius and the moon picture's width, as shares of the whole picture. */
const ORBIT = 0.5 / 1.136, MOON = 0.14 / 1.136
const FULL = 2 * Math.PI

function image(name: string) {
  return new Promise<HTMLImageElement>((done, failed) => {
    const picture = new Image()
    picture.onload = () => done(picture)
    picture.onerror = failed
    picture.src = files[`./assets/dials/${name}.webp`]
  })
}

/** The pictures of one orbit. A failed load is tried again the next time the orbit is needed. */
export function dialParts(area: SmartArea) {
  const saved = loading.get(area)
  if (saved) return saved
  const name = area.toLowerCase()
  const parts = Promise.all([image(name + '-off'), image(name + '-lit'), image(name + '-moon')])
    .then(([off, lit, moon]) => ({ off, lit, moon }))
  loading.set(area, parts)
  parts.catch(() => loading.delete(area))
  return parts
}

/** Where the moon stands in the picture, from 0 to 1 each way. `turn` runs clockwise from the top. */
export function onDial(turn: number) {
  return { x: 0.5 + Math.sin(turn * FULL) * ORBIT, y: 0.5 - Math.cos(turn * FULL) * ORBIT }
}

let trail: HTMLCanvasElement | undefined

export function drawDial(to: HTMLCanvasElement, parts: Parts, score: number) {
  const size = Math.round(to.clientWidth * Math.min(3, Math.max(2, window.devicePixelRatio || 1)))
  const pen = to.getContext('2d')
  if (!size || !pen) return
  if (to.width !== size) to.width = to.height = size
  pen.clearRect(0, 0, size, size)
  // The empty part stays quiet, so the light is what the eye follows.
  pen.globalAlpha = 0.42
  pen.drawImage(parts.off, 0, 0, size, size)
  pen.globalAlpha = 1
  const turn = Math.min(1, Math.max(0, score / 100))
  trail ??= document.createElement('canvas')
  const light = trail.getContext('2d')
  if (turn > 0 && light) {
    // The light trails off behind the moon. As the orbit closes the trail fills in, so a full one has no seam.
    const tail = 0.5 + 0.5 * Math.max(0, turn - 0.8) / 0.2
    trail.width = trail.height = size
    light.drawImage(parts.lit, 0, 0, size, size)
    light.globalCompositeOperation = 'destination-in'
    const fade = light.createConicGradient(-Math.PI / 2, size / 2, size / 2)
    fade.addColorStop(0, `rgb(0 0 0 / ${tail})`)
    fade.addColorStop(turn, '#000')
    light.fillStyle = fade
    light.beginPath()
    light.moveTo(size / 2, size / 2)
    light.arc(size / 2, size / 2, size, -Math.PI / 2, turn * FULL - Math.PI / 2)
    light.fill()
    pen.save()
    pen.shadowColor = '#ffd9a566'
    pen.shadowBlur = size * 0.022
    pen.drawImage(trail, 0, 0)
    pen.restore()
  }
  const spot = onDial(turn), moon = MOON * size
  pen.drawImage(parts.moon, spot.x * size - moon / 2, spot.y * size - moon / 2, moon, moon)
}
