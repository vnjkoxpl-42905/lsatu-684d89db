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
