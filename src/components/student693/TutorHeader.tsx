import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Bookmark, Search, X } from 'lucide-react'
import type { Message } from '@/hooks/useInbox'
import { stripHelpContextFromBody, isVisibleHelpAttachment } from '@/lib/inboxAttachments'
import mark from './assets/inscription.svg'

type Props = { saved:string[]; messages: Message[]; online: boolean; jump: (id: string) => void }

export function TutorHeader({messages,online,jump,saved}:Props) {
  const [panel,setPanel]=useState<'find'|'shared'|null>(null)
  const [term,setTerm]=useState('')
  const [cursor,setCursor]=useState(0)
  const find=useRef<HTMLButtonElement>(null)
  const shared=useRef<HTMLButtonElement>(null)
  const query=term.trim().toLowerCase()
  const files=messages.flatMap(m=>m.attachments.filter(isVisibleHelpAttachment).map(f=>({message:m.id,file:f})))
  const marked=messages.filter(m=>saved.includes(m.id))
  const matches=query?messages.filter(m=>[stripHelpContextFromBody(m.body||''),...m.attachments.filter(isVisibleHelpAttachment).map(f=>f.file_name)].some(v=>v.toLowerCase().includes(query))):[]
  const index=matches.length?cursor%matches.length:0
  const id=matches[index]?.id
  useEffect(()=>{if(panel==='find'&&id)jump(id)},[panel,id,jump])
  function close(){
    (panel==='shared'?shared:find).current?.focus()
    setPanel(null)
  }
  function step(n:number){
    if(matches.length)setCursor((index+n+matches.length)%matches.length)
  }
  return <div className="s-tutor" onKeyDown={e=>{if(e.key==='Escape'&&panel)close()}}>
    <header>
      <img src={mark} alt="" />
      <div><h1>Joshua</h1><p>Your tutor<span> · {online?'Online':'Away'}</span></p></div>
      <button ref={find} aria-label="Find in conversation" aria-expanded={panel==='find'} onClick={()=>setPanel(panel==='find'?null:'find')}><Search size={18}/><span>Find</span></button>
      <button ref={shared} aria-expanded={panel==='shared'} onClick={()=>setPanel(panel==='shared'?null:'shared')}><Bookmark size={17}/><span>Shared</span> {files.length+marked.length}<span className="sr-only">items</span></button>
    </header>
    {panel==='find'&&<div className="s-find">
      <input type="search" autoFocus value={term} aria-label="Find in this conversation" placeholder="Find in conversation" onChange={e=>{setTerm(e.target.value);setCursor(0)}} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();step(e.shiftKey?-1:1)}}}/>
      <output>{query?matches.length?(index+1)+' of '+matches.length:'No matches':''}</output>
      <button aria-label="Previous match" disabled={!matches.length} onClick={()=>step(-1)}><ArrowUp size={16}/></button>
      <button aria-label="Next match" disabled={!matches.length} onClick={()=>step(1)}><ArrowDown size={16}/></button>
      <button aria-label="Close search" onClick={close}><X size={16}/></button>
    </div>}
    {panel==='shared'&&<section className="s-shared" aria-label="Shared files and saved messages">
      <button onClick={close} autoFocus>Close <X size={16}/></button>
      {marked.length>0&&<h2>Saved messages</h2>}
      {marked.map(m=><button key={m.id} onClick={()=>{close();requestAnimationFrame(()=>jump(m.id))}}>{stripHelpContextFromBody(m.body||'').slice(0,125)||'Attachment'}</button>)}
      {files.length>0&&<h2>Shared files</h2>}
      {!files.length&&!marked.length&&<p>No shared files or saved messages yet.</p>}
      {files.map(({message,file})=><button key={file.id} onClick={()=>{close();requestAnimationFrame(()=>jump(message))}}>{file.file_name}</button>)}
    </section>}
  </div>
}