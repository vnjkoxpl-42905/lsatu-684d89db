import { describe, expect, it } from 'vitest'
import { along, landing, nextSpot, readSpot } from './toolbarPosition'

const W = 1440, H = 900, still = { x: 0, y: 0 }

describe('Where the toolbar lands', () => {
  it('goes to the nearest edge when it is dropped', () => {
    expect(landing({ x: 200, y: 400 }, still, W, H)).toMatchObject({ dock: 'left', x: 0 })
    expect(landing({ x: 1300, y: 300 }, still, W, H)).toMatchObject({ dock: 'right', x: 1 })
    expect(landing({ x: 900, y: 700 }, still, W, H)).toMatchObject({ dock: 'bottom', y: 1 })
  })
  it('goes where a flick is heading, even from the far side', () => {
    expect(landing({ x: 1300, y: 450 }, { x: -1800, y: 40 }, W, H).dock).toBe('left')
    expect(landing({ x: 140, y: 450 }, { x: 1800, y: 40 }, W, H).dock).toBe('right')
    expect(landing({ x: 1300, y: 300 }, { x: -300, y: 1600 }, W, H).dock).toBe('bottom')
  })
  it('treats a slow release as a drop, and a flick straight up as one too', () => {
    expect(landing({ x: 1300, y: 450 }, { x: -200, y: 0 }, W, H).dock).toBe('right')
    expect(landing({ x: 1300, y: 450 }, { x: 0, y: -2000 }, W, H).dock).toBe('right')
  })
  it('carries a flick along the edge and stays inside the window', () => {
    expect(landing({ x: 1300, y: 300 }, { x: 900, y: 500 }, W, H).y).toBeCloseTo(390 / 900)
    expect(landing({ x: 1300, y: 860 }, { x: 4000, y: 900 }, W, H).y).toBe(1)
  })
  it('rests in the middle when it is let go close to it', () => {
    expect(along('bottom', { x: 700, y: 800 }, W, H).x).toBe(.5)
    expect(along('left', { x: 20, y: 470 }, W, H).y).toBe(.5)
    expect(along('left', { x: 20, y: 520 }, W, H).y).toBeCloseTo(520 / 900)
  })
})

describe('Saved spots', () => {
  it('moves a toolbar that was left out on the page to an edge', () => {
    expect(readSpot('{"dock":"float","x":0.5,"y":1}')).toEqual({ dock: 'bottom', x: .5, y: 1 })
    expect(readSpot('{"dock":"float","x":0.9,"y":0.4}')).toMatchObject({ dock: 'right' })
    expect(readSpot('{"dock":"left","x":0,"y":0.3}')).toEqual({ dock: 'left', x: 0, y: .3 })
  })
  it('ignores anything it cannot read', () => {
    for (const saved of [null, '', 'x', '{}', '{"dock":"top","x":0,"y":0}', '{"dock":"left","x":"0","y":0}']) expect(readSpot(saved)).toBeNull()
  })
  it('steps from one spot to the next and stops at the ends', () => {
    const left = { dock: 'left', x: 0, y: .5 } as const
    expect(nextSpot(left, -1)).toEqual(left)
    expect(nextSpot(left, 1)).toEqual({ dock: 'bottom', x: 0, y: 1 })
    expect(nextSpot({ dock: 'bottom', x: .62, y: 1 }, 1)).toEqual({ dock: 'bottom', x: 1, y: 1 })
    expect(nextSpot({ dock: 'bottom', x: .62, y: 1 }, -1)).toEqual({ dock: 'bottom', x: .5, y: 1 })
  })
})
