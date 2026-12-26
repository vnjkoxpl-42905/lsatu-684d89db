import { useState, type ReactNode, type MouseEventHandler, type Ref } from 'react'
import { ArrowRight, ChevronRight } from 'lucide-react'
import { usePracticeRating } from '@/hooks/usePracticeRating'
import { MIN_RATED_ANSWERS } from '@/lib/practiceRating'
import { Meridian } from './Meridian'

type Props = {
  area:'LR'|'RC'; count:number; changeCount:(n:number)=>void; levels:number[]; changeLevels:(levels:number[])=>void
  previewRef?:Ref<HTMLButtonElement>; filtersOpen?:boolean; total:number; description:string; onFilters:MouseEventHandler<HTMLButtonElement>; onPick:MouseEventHandler<HTMLButtonElement>
  onPreview:()=>void; disabled:boolean; hint?:string; extras?:ReactNode; onSmart?:()=>void
}

export function CustomDrill({area,previewRef,filtersOpen,count,changeCount,levels,changeLevels,total,description,onFilters,onPick,onPreview,disabled,hint,extras,onSmart}:Props) {
  const [other,setOther]=useState(false)
  const [custom,setCustom]=useState('')
  const lr=area==='LR'
  const options=lr?[1,5,10,15,25]:[1,2,3,4]
  const unit=lr?'question':'passage'
  const {profile,loading}=usePracticeRating()
  const rating=profile?.[area]
  const number=Number(custom)
  const invalid=other&&(!Number.isInteger(number)||number<1||number>(lr?100:8))
  function update(value:string){
    setCustom(value)
    const n=Number(value)
    if(Number.isInteger(n)&&n>0&&n<=(lr?100:8)) changeCount(n)
  }
  return <section className="s-build" aria-label="Custom Drill">
    <div className="s-setup">
      <header><h2>Custom Drill</h2><span aria-live="polite">{total} {unit}{total===1?'':'s'} available</span></header>
      <button className="s-filters" aria-expanded={filtersOpen} aria-controls={filtersOpen===undefined?undefined:"student-lr-filters"} type="button" onClick={onFilters}><strong>{description}</strong><span>Filters <ChevronRight size={16}/></span></button>
      <h3>Difficulty <small>Choose any</small></h3>
      <div className="s-level" role="group" aria-label="Difficulty">
        <button type="button" aria-pressed={!levels.length} onClick={()=>changeLevels([])}>All</button>
        {[1,2,3,4,5].map(n=><button key={n} type="button" aria-pressed={levels.includes(n)}
          onClick={()=>changeLevels(levels.includes(n)?levels.filter(x=>x!==n):[...levels,n])}>{n}</button>)}
      </div>
      <h3>{lr?'Questions':'Passages'} <small>Choose one</small></h3>
      <div className="s-total" role="group" aria-label={lr?'Questions':'Passages'}>
        {options.map(n=><button key={n} type="button" aria-pressed={!other&&count===n} onClick={()=>{setOther(false);changeCount(n)}}>{n}</button>)}
        <button type="button" aria-pressed={other||!options.includes(count)} onClick={()=>{setOther(true);setCustom(String(count))}}>{!other&&!options.includes(count)?count:'Other'}</button>
      </div>
      {other&&<label className="s-other">Choose 1 to {lr?100:8}<input autoFocus type="number" min={1} max={lr?100:8} aria-invalid={invalid} value={custom} onChange={e=>update(e.target.value)}/></label>}
      {extras&&<fieldset disabled={lr && invalid} className="s-options min-w-0">{extras}</fieldset>}
      <footer><button type="button" className="s-preview" ref={previewRef} onClick={onPreview} disabled={invalid||disabled}>{invalid ? "Preview" : `Preview ${count} ${unit}${count===1?'':'s'}`} <ArrowRight size={16}/></button>
        <button type="button" onClick={onPick}>Pick {unit}s</button></footer>
      {hint&&<p role="status">{hint}</p>}
    </div>
    <div className="s-sky">
      <Meridian/>
      <strong>{lr?'Logical Reasoning':'Reading Comprehension'} rating <span>{loading?'Loading':rating&&rating.count>=MIN_RATED_ANSWERS?Math.round(rating.rating):'Pending'}</span></strong>
      {onSmart&&<button type="button" className="s-smart" onClick={onSmart}>Smart Drill <span>1 {unit}</span></button>}
    </div>
  </section>
}