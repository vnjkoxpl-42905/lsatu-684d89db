import './citation.css'
import { useDeferredValue, useMemo, useRef, useState, type MouseEvent } from 'react'
import { ChevronRight, Hash, X } from 'lucide-react'
import { closestLrHits, runFinderSearch, type FinderHit } from '@/components/questionfinder/questionFinderSearch'
import { useFinderAddressIndex } from '@/components/questionfinder/useFinderAddressIndex'
import { useQuestionFinderBanks } from '@/components/questionfinder/useQuestionFinderBanks'
import { pickerView, sectionKind, sectionSize } from './questionPicker'

function address(hit:FinderHit) {
  if(hit.bank==='lr') return 'PT '+hit.pt+' · S'+hit.section+' · Q'+hit.qnum+' · LR'
  return 'PT '+hit.preptest+' · S'+hit.section+' · '+(hit.qnum?'Q'+hit.qnum:'Passage '+hit.setNumber)+' · RC'
}

// Insert an address only. No answer, history, or automatic send.
export function QuestionCitation({insert,disabled}:{insert:(text:string)=>void;disabled:boolean}) {
  const ref=useRef<HTMLDialogElement>(null)
  const field=useRef<HTMLInputElement>(null)
  const list=useRef<HTMLDivElement>(null)
  const [open,setOpen]=useState(false)
  const [query,setQuery]=useState('')
  // The small address list draws the choices at once. The full questions load behind it, for searching by words.
  const index=useFinderAddressIndex(open)
  const banks=useQuestionFinderBanks(open)
  const view=useMemo(()=>pickerView(query,index.tests),[query,index.tests])
  const words=useDeferredValue(view.step==='text'?query.trim():'')
  const {hits,closest}=useMemo(()=>{
    if(!words)return {hits:[] as FinderHit[],closest:false}
    const found=runFinderSearch({query:words,lr:banks.lr,rcPassages:banks.rcPassages,rcQuestions:banks.rcQuestions,limit:8,rcLimit:6})
    const exact:FinderHit[]=[...found.lr,...found.rc]
    return exact.length?{hits:exact,closest:false}:{hits:closestLrHits(words,banks.lr) as FinderHit[],closest:true}
  },[words,banks.lr,banks.rcPassages,banks.rcQuestions])

  function add(text:string){ ref.current?.close(); insert(text) }
  function step(next:string,e?:MouseEvent){
    setQuery(next)
    list.current?.scrollTo?.({top:0})
    // A tap keeps the choices in view. Focusing the field would bring up the phone keyboard over them.
    const typing=!e||!e.detail||!window.matchMedia?.('(pointer:coarse)').matches
    ;(typing?field.current:list.current)?.focus()
  }
  function enter(){
    if(view.step==='tests'&&query.trim()&&!view.missing)step(`PT ${view.tests[0].pt} `)
    else if(view.step==='questions'&&view.exact)add(view.exact)
    else if(view.step==='text'&&hits[0]&&!closest)add(address(hits[0]))
  }

  const waiting=view.step==='text'&&!!query.trim()&&!hits.length&&(banks.loading||words!==query.trim())
  return <>
    <button type="button" className="s-cite" disabled={disabled} onClick={()=>{setOpen(true);setQuery('');ref.current?.showModal();field.current?.focus()}}><Hash size={16}/>Question</button>
    <dialog onClick={e=>{if(e.target===ref.current)ref.current?.close()}} ref={ref} className="s-panel s-picker" aria-label="Add a question" onClose={()=>setOpen(false)}>
      <section>
        <header><h2>Add a question</h2><button type="button" aria-label="Close question search" onClick={()=>ref.current?.close()}><X size={18}/></button></header>
        <input ref={field} type="search" autoComplete="off" aria-label="Find a question to add" placeholder="PT 101 S2 Q1, or words you remember" value={query}
          onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();enter()}}}/>
        {(view.step==='sections'||view.step==='questions')&&<nav aria-label="Where you are">
          <button type="button" onClick={e=>step('',e)}>All PrepTests</button><ChevronRight size={14} aria-hidden="true"/>
          {view.step==='questions'
            ?<><button type="button" onClick={e=>step(`PT ${view.test.pt} `,e)}>PT {view.test.pt}</button>{view.section&&<><ChevronRight size={14} aria-hidden="true"/><span>Section {view.section}</span></>}</>
            :<span>PT {view.test.pt}</span>}
        </nav>}
        <div className="s-results" ref={list} tabIndex={-1}>
          {'missing' in view&&view.missing&&<p role="status">{view.missing}</p>}
          {view.step==='tests'&&<div role="group" aria-label="PrepTests">
            <h3>{query.trim()&&!view.missing?'Matching PrepTests':'Choose a PrepTest'}</h3>
            <div className="s-pick-grid">{view.tests.map(test=><button type="button" key={test.pt} aria-label={'PrepTest '+test.pt} onClick={e=>step(`PT ${test.pt} `,e)}>{test.pt}</button>)}</div>
          </div>}
          {view.step==='sections'&&view.test.sections.map(section=><button type="button" key={section.section} className="s-pick-row" onClick={e=>step(`PT ${view.test.pt} S${section.section} `,e)}>
            <strong>Section {section.section}</strong><small>{sectionKind(section)}, {sectionSize(section)} questions</small><ChevronRight size={16} aria-hidden="true"/>
          </button>)}
          {view.step==='questions'&&view.groups.map(group=><div role="group" aria-label={group.title} key={group.key}>
            <h3>{group.title}</h3>
            <div className="s-pick-grid">
              {group.address&&<button type="button" className="s-pick-all" onClick={()=>add(group.address!)}>Whole passage</button>}
              {group.questions.map(question=><button type="button" key={question.address} aria-label={'Question '+question.number} onClick={()=>add(question.address)}>{question.number}</button>)}
            </div>
          </div>)}
          {view.step==='text'&&<>
            {!query.trim()&&index.loading&&<p role="status">Loading PrepTests…</p>}
            {!query.trim()&&index.failed&&<p role="alert">The PrepTest list did not load. <button type="button" onClick={index.retry}>Try again</button></p>}
            {waiting&&!banks.error&&<p role="status">Searching…</p>}
            {banks.error&&<p role="alert">{banks.error} <button type="button" onClick={banks.retry}>Try again</button></p>}
            {query.trim()&&!hits.length&&!waiting&&!banks.error&&<p role="status">No question has those words. Try fewer of them, or a PrepTest number.</p>}
            {closest&&hits.length>0&&<h3>Closest matches</h3>}
            {hits.map(hit=><button type="button" key={hit.key} className="s-pick-hit" onClick={()=>add(address(hit))}>
              <span><strong>{address(hit)}</strong><small>{hit.bank==='lr'?hit.qtype:hit.title}</small></span>
              {hit.snippet&&<span>{hit.snippet.before.replace(/^(?:…|\.{3})\s*\S+\s/,'… ')}<mark>{hit.snippet.match}</mark>{hit.snippet.after}</span>}
            </button>)}
          </>}
        </div>
      </section>
    </dialog>
  </>
}
