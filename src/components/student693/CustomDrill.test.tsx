import { useState } from 'react'
import { scoreSmartAnswer } from '@/components/drill/SmartDrillProgress'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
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

/** The value printed beside a field's name. */
const value = (field:string) => screen.getByText(field).parentElement!.querySelector('strong')!.textContent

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
  it('takes a ready size at once and any other size once it is valid', () => {
    render(<Builder area="LR"/>)
    expect(screen.getByRole('button',{name:'5 questions'})).toHaveAttribute('aria-pressed','true')
    fireEvent.click(screen.getByRole('button',{name:'10 questions'}))
    expect(value('Questions')).toBe('10')
    fireEvent.click(screen.getByRole('button',{name:'Another number of questions'}))
    const size = screen.getByRole('spinbutton'), apply = screen.getByRole('button',{name:'Apply'})
    fireEvent.change(size,{target:{value:'101'}})
    expect(apply).toBeDisabled()
    fireEvent.change(size,{target:{value:'7'}})
    fireEvent.click(apply)
    expect(value('Questions')).toBe('7')
    expect(screen.getByRole('button',{name:'Review & start'})).toBeEnabled()
    expect(screen.getByRole('button',{name:'Smart Drill'})).toBeEnabled()
  })
  it('sets the number of passages on one slider', () => {
    render(<Builder area="RC"/>)
    const passages = screen.getByRole('slider',{name:'Passages'})
    expect(passages).toHaveAttribute('aria-valuetext','1 passage')
    fireEvent.change(passages,{target:{value:'7'}})
    expect(passages).toHaveAttribute('aria-valuetext','7 passages')
    expect(document.querySelectorAll('.drill-sheets [data-on]')).toHaveLength(7)
  })
  it.each([['LR','Any level','Any level'],['RC','Adaptive','Use adaptive']] as const)('%s allows several difficulty levels, then resets them together', (area,none,reset) => {
    render(<Builder area={area}/>)
    expect(value('Difficulty')).toBe(none)
    const press = (...levels:number[]) => levels.forEach(n=>fireEvent.click(screen.getByRole('button',{name:'Level '+n})))
    press(4); expect(value('Difficulty')).toBe('Level 4')
    press(2); expect(value('Difficulty')).toBe('2, 4')
    press(3); expect(value('Difficulty')).toBe('2 to 4')
    fireEvent.click(screen.getByRole('button',{name:reset}))
    expect(value('Difficulty')).toBe(none)
    expect(screen.queryByRole('button',{name:reset})).toBeNull()
  })
})
