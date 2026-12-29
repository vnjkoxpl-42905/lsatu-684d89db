import './builder.css'
import { useState, type CSSProperties, type ReactNode, type MouseEventHandler, type Ref } from 'react'
import { ArrowRight, ChevronDown, ChevronRight, Clock3 } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { levelText } from './levelText'
import { Meridian } from './Meridian'
import { SmartScoreGauge } from './SmartScoreGauge'

type Props = {
  area:'LR'|'RC'; count:number; changeCount:(n:number)=>void; levels:number[]; changeLevels:(levels:number[])=>void
  previewRef?:Ref<HTMLButtonElement>; filtersOpen?:boolean; description:string; onFilters:MouseEventHandler<HTMLButtonElement>
  onPreview:()=>void; disabled:boolean; hint?:ReactNode; onSmart?:()=>void; headingId?:string
  /** Logical Reasoning: opens the question list, and the actions beside the title. */
  onPick?:MouseEventHandler<HTMLButtonElement>; extras?:ReactNode
  /** Reading Comprehension: who picks the passages, what stands in the grid when the student does, and the timing and answer fields. */
  own?:{ on:boolean; change:(on:boolean)=>void; body:ReactNode }; settings?:ReactNode
}

const LEVELS = [1,2,3,4,5], MAX_PASSAGES = 8, SIZES = [1,5,10,15,25], MAX_QUESTIONS = 100

/** How many passages, drawn as the passages themselves. A slider underneath takes the click, the drag and the arrow keys. */
function PassageCount({count,change}:{count:number; change:(n:number)=>void}) {
  return <div className="drill-cell">
    <div className="drill-cell-head"><label htmlFor="drill-passages">Passages</label><strong aria-hidden="true">{count}</strong></div>
    <div className="drill-sheets" style={{'--n':MAX_PASSAGES} as CSSProperties}>
      {Array.from({length:MAX_PASSAGES},(_,i)=><i key={i} data-on={i<count||undefined} style={{'--i':i} as CSSProperties}/>)}
      <input id="drill-passages" type="range" min={1} max={MAX_PASSAGES} step={1} value={count}
        aria-valuetext={count===1?'1 passage':count+' passages'} onChange={e=>change(Number(e.target.value))}/>
    </div>
  </div>
}

function QuestionCount({count,change}:{count:number; change:(n:number)=>void}) {
  const [open,setOpen] = useState(false)
  const [draft,setDraft] = useState('')
  const number = Number(draft)
  const valid = Number.isInteger(number) && number >= 1 && number <= MAX_QUESTIONS
  const other = !SIZES.includes(count)
  return <div className="drill-cell">
    <div className="drill-cell-head"><span id="drill-questions">Questions</span><strong>{count}</strong></div>
    <div className="drill-sizes" role="group" aria-labelledby="drill-questions">
      {SIZES.map(n=><button key={n} type="button" aria-pressed={count===n} aria-label={n===1?'1 question':n+' questions'} onClick={()=>change(n)}>{n}</button>)}
      <Popover open={open} onOpenChange={next=>{setOpen(next); if(next)setDraft(String(count))}}>
        <PopoverTrigger asChild><button type="button" aria-label="Another number of questions" data-on={other||undefined}>{other?count:'Other'}<ChevronDown size={14}/></button></PopoverTrigger>
        <PopoverContent className="drill-choices" collisionPadding={12} align="end" aria-label="Questions">
          <form onSubmit={e=>{e.preventDefault(); if(valid){change(number);setOpen(false)}}}>
            <label>1 to {MAX_QUESTIONS}<input type="number" min={1} max={MAX_QUESTIONS} inputMode="numeric" value={draft} aria-label="Number of questions"
              onFocus={e=>e.target.select()} onChange={e=>setDraft(e.target.value)} aria-invalid={!valid}/></label>
            <button disabled={!valid} type="submit">Apply</button>
          </form>
        </PopoverContent>
      </Popover>
    </div>
  </div>
}

function Difficulty({levels,change,none,reset}:{levels:number[]; change:(levels:number[])=>void; none:string; reset:string}) {
  return <div className="drill-cell">
    <div className="drill-cell-head"><span id="drill-difficulty">Difficulty</span>
      {levels.length>0&&<button type="button" className="drill-reset" onClick={()=>change([])}>{reset}</button>}
      <strong>{levels.length===0?none:levels.length===1?'Level '+levels[0]:levelText(levels)}</strong></div>
    <div className="drill-levels" role="group" aria-labelledby="drill-difficulty" data-open={!levels.length||undefined}>
      {LEVELS.map(n=><button key={n} type="button" aria-label={'Level '+n} aria-pressed={levels.includes(n)} style={{'--i':n} as CSSProperties}
        onClick={()=>change(levels.includes(n)?levels.filter(x=>x!==n):[...levels,n])}><i/><span>{n}</span></button>)}
    </div>
  </div>
}

export function CustomDrill({area,previewRef,filtersOpen,count,changeCount,levels,changeLevels,description,onFilters,onPick,onPreview,disabled,hint,extras,own,settings,onSmart,headingId}:Props) {
  const lr = area === 'LR'
  return <section className="s-build" aria-label="Custom Drill">
    <div className="s-setup">
      <header>
        <h2 id={headingId} tabIndex={headingId?-1:undefined}>Custom Drill</h2>
        {lr ? <div className="s-save-actions">{extras}</div> : own &&
          <div className="drill-who" role="group" aria-label="Who picks the passages">
            <button type="button" aria-pressed={!own.on} onClick={()=>own.change(false)}>Choose for me</button>
            <button type="button" aria-pressed={own.on} onClick={()=>own.change(true)}>I’ll choose</button>
          </div>}
      </header>
      {own?.on && <div className="drill-own">{own.body}</div>}
      <div className="drill-grid" data-own={own?.on||undefined} data-area={area}>
        {!own?.on && <>
          {lr ? <QuestionCount count={count} change={changeCount}/> : <PassageCount count={count} change={changeCount}/>}
          <Difficulty levels={levels} change={changeLevels} none={lr?'Any level':'Adaptive'} reset={lr?'Any level':'Use adaptive'}/>
          <button type="button" className="drill-cell drill-open" aria-haspopup="dialog" aria-expanded={filtersOpen} title={description} onClick={onFilters}>
            <span>Filters</span><strong>{description}</strong><ChevronRight size={16} aria-hidden="true"/>
          </button>
        </>}
        {settings}
      </div>
      <footer>
        <button type="button" className="s-preview" ref={previewRef} onClick={onPreview} disabled={disabled}>
          Review &amp; start <ArrowRight size={16}/>
        </button>
        {onPick && <button type="button" onClick={onPick}>Pick questions</button>}
        {lr && <span className="drill-pace"><Clock3 size={15}/> Untimed</span>}
        {!lr && <p className="drill-note" role="status">{hint}</p>}
      </footer>
      {lr&&hint&&<p role="status">{hint}</p>}
    </div>
    <div className="s-sky">
      <Meridian/>
      <SmartScoreGauge area={area}/>
      {onSmart&&<button type="button" className="s-smart" onClick={onSmart}>Smart Drill <ArrowRight size={16} aria-hidden="true"/></button>}
    </div>
  </section>
}
