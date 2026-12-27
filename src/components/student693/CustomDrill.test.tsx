import { useState } from 'react'
import { scoreSmartAnswer } from '@/components/drill/SmartDrillProgress'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CustomDrill } from './CustomDrill'

vi.mock('./Meridian', () => ({ Meridian: () => null }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({user:{id:'builder'}}) }))

afterEach(cleanup)

function Builder({ area }: { area:'LR'|'RC' }) {
  const [levels, setLevels] = useState<number[]>([])
  const [count, setCount] = useState(area === 'LR' ? 5 : 1)
  return <CustomDrill area={area} levels={levels} changeLevels={setLevels}
    count={count} changeCount={setCount} disabled={false}
    description={area==='LR'?'All question types':'All topics'}
    onSmart={vi.fn()} onPick={vi.fn()} onFilters={vi.fn()} onPreview={vi.fn()} />
}

describe('Compact drill setup', () => {
  it('shares one score across subjects, ignores duplicates and bounds the score', () => {
    const view=render(<Builder area="LR"/>)
    const score=screen.getByRole('img',{name:'Smart score: 50 out of 100'})
    // The name is for screen readers. On screen it is the number and how far round the moon is.
    expect(score).toHaveTextContent(/^50$/)
    expect(score.style.getPropertyValue('--score')).toBe('50')
    act(()=>{
      scoreSmartAnswer('other','unrelated',false)
      scoreSmartAnswer('builder','first',true)
      scoreSmartAnswer('builder','first',true)
    })
    view.rerender(<Builder area="RC"/>)
    expect(screen.getByRole('img',{name:'Smart score: 60 out of 100'})).toBeInTheDocument()
    act(()=>{for(let n=0;n<8;n++)scoreSmartAnswer('builder','wrong'+n,false)})
    expect(screen.getByRole('img',{name:'Smart score: 0 out of 100'})).toBeInTheDocument()
    act(()=>{for(let n=0;n<12;n++)scoreSmartAnswer('builder','right'+n,true)})
    expect(screen.getByRole('img',{name:'Smart score: 100 out of 100'})).toBeInTheDocument()
  })
  it.each(['LR','RC'] as const)('keeps the selected %s size until a valid custom size is applied', area => {
    render(<Builder area={area}/>)
    expect(screen.queryByText(/available|choose any/i)).toBeNull()
    fireEvent.click(screen.getByRole('button',{name: area==='LR'?/Questions 5/:/Passages 1/}))
    const size = screen.getByRole('spinbutton')
    const apply = screen.getByRole('button',{name:'Apply'})
    fireEvent.change(size,{target:{value:area==='LR'?'101':'9'}})
    expect(apply).toBeDisabled()
    fireEvent.change(size,{target:{value:'7'}})
    fireEvent.click(apply)
    expect(screen.getByRole('button',{name:area==='LR'?'Questions 7':'Passages 7'})).toBeEnabled()
    expect(screen.getByRole('button',{name:'Review & start'})).toBeEnabled()
    expect(screen.getByRole('button',{name:'Smart Drill'})).toBeEnabled()
  })
  it('allows several difficulty levels, then resets them together', () => {
    render(<Builder area="LR"/>)
    fireEvent.click(screen.getByRole('button',{name:'Difficulty Any'}))
    const choices = within(screen.getByRole('dialog',{name:'Difficulty'}))
    for(const name of ['4','2']) fireEvent.click(choices.getByRole('button',{name}))
    expect(screen.getByRole('button',{name:'Difficulty 2, 4'})).toBeInTheDocument()
    fireEvent.click(choices.getByRole('button',{name:'Any'}))
    expect(screen.getByRole('button',{name:'Difficulty Any'})).toBeInTheDocument()
  })
})
