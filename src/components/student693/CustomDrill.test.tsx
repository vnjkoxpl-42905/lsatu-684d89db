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
  it('keeps a separate score for each section, ignores duplicates and bounds the score', () => {
    const view=render(<Builder area="LR"/>)
    const score=screen.getByRole('img',{name:'LR Smart score: 50 out of 100'})
    expect(score).toHaveTextContent(/^50LR$/)
    act(()=>{
      scoreSmartAnswer('other','LR','unrelated',false)
      scoreSmartAnswer('builder','LR','first',true)
      scoreSmartAnswer('builder','LR','first',true)
    })
    expect(screen.getByRole('img',{name:'LR Smart score: 60 out of 100'})).toBeInTheDocument()
    view.rerender(<Builder area="RC"/>)
    expect(screen.getByRole('img',{name:'RC Smart score: 50 out of 100'})).toBeInTheDocument()
    act(()=>{for(let n=0;n<8;n++)scoreSmartAnswer('builder','RC','wrong'+n,false)})
    expect(screen.getByRole('img',{name:'RC Smart score: 0 out of 100'})).toBeInTheDocument()
    act(()=>{for(let n=0;n<12;n++)scoreSmartAnswer('builder','RC','right'+n,true)})
    expect(screen.getByRole('img',{name:'RC Smart score: 100 out of 100'})).toBeInTheDocument()
    view.rerender(<Builder area="LR"/>)
    expect(screen.getByRole('img',{name:'LR Smart score: 60 out of 100'})).toBeInTheDocument()
  })
  it('carries the old shared score into each section that earned it, and leaves the saved copy alone', () => {
    const saved=(recent:string[])=>JSON.stringify({points:80,recent})
    const old='lsatu.smart-score.v1.builder'
    const reset=()=>{for(const area of ['LR','RC'])localStorage.removeItem('lsatu.smart-score.v2.'+area+'.builder')}
    reset()
    localStorage.setItem(old,saved(['lr:q1:1','lr:q2:2']))
    const view=render(<Builder area="LR"/>)
    expect(screen.getByRole('img',{name:'LR Smart score: 80 out of 100'})).toBeInTheDocument()
    // An answer the shared score already counted is not counted again.
    act(()=>{scoreSmartAnswer('builder','LR','lr:q2:2',true);scoreSmartAnswer('builder','LR','lr:q3:3',false)})
    expect(screen.getByRole('img',{name:'LR Smart score: 70 out of 100'})).toBeInTheDocument()
    view.rerender(<Builder area="RC"/>)
    expect(screen.getByRole('img',{name:'RC Smart score: 50 out of 100'})).toBeInTheDocument()
    expect(localStorage.getItem(old)).toBe(saved(['lr:q1:1','lr:q2:2']))
    view.unmount()
    reset()
    localStorage.setItem(old,saved(['lr:q1:1','rc:s1:q1']))
    render(<><Builder area="LR"/><Builder area="RC"/></>)
    expect(screen.getAllByRole('img',{name:/^(LR|RC) Smart score: 80 out of 100$/})).toHaveLength(2)
    reset()
    localStorage.removeItem(old)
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
