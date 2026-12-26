import { useRef, useState } from 'react'
import { Hash, X } from 'lucide-react'
import { useQuestionFinderBanks } from '@/components/questionfinder/useQuestionFinderBanks'
import { runFinderSearch, type FinderHit } from '@/components/questionfinder/questionFinderSearch'

function address(hit:FinderHit) {
  if(hit.bank==='lr') return 'PT '+hit.pt+' · S'+hit.section+' · Q'+hit.qnum+' · LR'
  return 'PT '+hit.preptest+' · S'+hit.section+' · '+(hit.qnum?'Q'+hit.qnum:'Passage '+hit.setNumber)+' · RC'
}

// Insert an address only. No answer, history, or automatic send.
export function QuestionCitation({insert,disabled}:{insert:(text:string)=>void;disabled:boolean}) {
  const ref=useRef<HTMLDialogElement>(null)
  const [open,setOpen]=useState(false)
  const [query,setQuery]=useState('')
  const banks=useQuestionFinderBanks(open)
  const input=query.trim()
  const hits=input?runFinderSearch({query:input,lr:banks.lr,rcPassages:banks.rcPassages,rcQuestions:banks.rcQuestions,limit:6,rcLimit:6}):null
  const items=hits?[...hits.lr,...hits.rc]:[]
  return <>
    <button type="button" className="s-cite" disabled={disabled} onClick={()=>{setOpen(true);setQuery('');ref.current?.showModal();ref.current?.querySelector('input')?.focus()}}><Hash size={16}/>Question</button>
    <dialog onClick={e=>{if(e.target===ref.current)ref.current?.close()}} ref={ref} className="s-panel" aria-label="Add a question" onClose={()=>setOpen(false)}>
      <section>
        <header><h2>Add a question</h2><button type="button" aria-label="Close question search" onClick={()=>ref.current?.close()}><X size={18}/></button></header>
        <input autoFocus type="search" aria-label="Find a question to add" placeholder="PT 101 S2 Q1 or a phrase" value={query} onChange={e=>setQuery(e.target.value)}/>
        <div className="s-results">
          {banks.loading&&<p role="status">Loading questions…</p>}
          {banks.error&&<p role="alert">{banks.error} <button type="button" onClick={banks.retry}>Try again</button></p>}
          {input&&!items.length&&!banks.loading&&!banks.error&&<p role="status">No matching questions.</p>}
          {items.map(hit=><button type="button" key={hit.key} onClick={()=>{ref.current?.close();insert(address(hit))}}>
            <strong>{address(hit)}</strong> {hit.bank==='lr'?hit.qtype:hit.title}
          </button>)}
        </div>
      </section>
    </dialog>
  </>
}
