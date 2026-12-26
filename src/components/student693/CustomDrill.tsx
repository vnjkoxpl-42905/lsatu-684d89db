import { useState, type ReactNode, type MouseEventHandler, type Ref } from 'react'
import { ArrowRight, ChevronDown, ChevronRight, Clock3 } from 'lucide-react'
import { useSmartScore } from '@/components/drill/SmartDrillProgress'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Meridian } from './Meridian'

type Props = {
  area:'LR'|'RC'; count:number; changeCount:(n:number)=>void; levels:number[]; changeLevels:(levels:number[])=>void
  previewRef?:Ref<HTMLButtonElement>; filtersOpen?:boolean; description:string; onFilters:MouseEventHandler<HTMLButtonElement>; onPick:MouseEventHandler<HTMLButtonElement>
  onPreview:()=>void; disabled:boolean; hint?:string; extras?:ReactNode; conditions?:string; onSmart?:()=>void
}

export function CustomDrill({area,previewRef,filtersOpen,count,changeCount,levels,changeLevels,description,onFilters,onPick,onPreview,disabled,hint,extras,conditions,onSmart}:Props) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const lr = area === 'LR'
  const options = lr ? [1,5,10,15,25] : [1,2,3,4]
  const unit = lr ? 'question' : 'passage'
  const max = lr ? 100 : 8
  const number = Number(draft)
  const valid = Number.isInteger(number) && number >= 1 && number <= max
  const score = useSmartScore()
  const difficulty = levels.length ? [...levels].sort().join(', ') : lr ? 'Any' : 'Adaptive'
  function choose(n:number) {
    changeCount(n)
    setEditing(false)
  }
  return <section className="s-build" aria-label="Custom Drill">
    <div className="s-setup">
      <header>
        <h2>Custom Drill</h2>
        {lr ? <div className="s-save-actions">{extras}</div> :
          <Popover>
            <PopoverTrigger asChild>
              <button type="button" className="drill-conditions" aria-label={'Timing and answers, '+conditions}>
                <Clock3 size={15}/>{conditions}<ChevronDown size={15}/>
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" collisionPadding={12} className="drill-choices drill-settings" aria-label="Timing and answers">
              {extras}
            </PopoverContent>
          </Popover>}
      </header>
      <div className="drill-fields">
        <button type="button" className="drill-field" aria-haspopup="dialog" aria-expanded={filtersOpen}
          title={description} onClick={onFilters}>
          <span>Filters</span><strong>{description}</strong><ChevronRight size={16}/>
        </button>
        <Popover>
          <PopoverTrigger asChild>
            <button type="button" className="drill-field" title={difficulty}>
              <span>Difficulty</span><strong>{difficulty}</strong><ChevronDown size={16}/>
            </button>
          </PopoverTrigger>
          <PopoverContent className="drill-choices" collisionPadding={12} aria-label="Difficulty">
            <p>Choose one or more levels</p>
            <div className="drill-presets">
              <button type="button" aria-pressed={!levels.length} onClick={()=>changeLevels([])}>{lr?'Any':'Auto'}</button>
              {[1,2,3,4,5].map(n=><button key={n} type="button" aria-pressed={levels.includes(n)}
                onClick={()=>changeLevels(levels.includes(n)?levels.filter(x=>x!==n):[...levels,n])}>{n}</button>)}
            </div>
          </PopoverContent>
        </Popover>
        <Popover open={editing} onOpenChange={open=>{setEditing(open); if(open)setDraft(String(count))}}>
          <PopoverTrigger asChild>
            <button type="button" className="drill-field">
              <span>{lr?'Questions':'Passages'}</span><strong>{count}</strong><ChevronDown size={16}/>
            </button>
          </PopoverTrigger>
          <PopoverContent className="drill-choices" collisionPadding={12} align="end" aria-label={lr?'Questions':'Passages'}>
            <div className="drill-presets">
              {options.map(n=><button key={n} type="button" aria-pressed={count===n} onClick={()=>choose(n)}>{n}</button>)}
            </div>
            <form onSubmit={e=>{e.preventDefault();if(valid)choose(number)}}>
              <label>Custom (1 to {max})<input type="number" min={1} max={max} inputMode="numeric" value={draft}
                onFocus={e=>e.target.select()} onChange={e=>setDraft(e.target.value)} aria-invalid={!valid}/></label>
              <button disabled={!valid} type="submit">Apply</button>
            </form>
          </PopoverContent>
        </Popover>
      </div>
      <footer>
        <button type="button" className="s-preview" ref={previewRef} onClick={onPreview} disabled={disabled}>
          Review &amp; start <ArrowRight size={16}/>
        </button>
        <button type="button" onClick={onPick}>Pick {unit}s</button>
        {lr && <span className="drill-pace"><Clock3 size={15}/> Untimed</span>}
      </footer>
      {hint&&<p role="status">{hint}</p>}
    </div>
    <div className="s-sky">
      <Meridian/>
      <strong>Smart score <span>{score}/100</span></strong>
      {onSmart&&<button type="button" className="s-smart" onClick={onSmart}>Smart Drill <ArrowRight size={16} aria-hidden="true"/></button>}
    </div>
  </section>
}