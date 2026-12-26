import { useRef, useState } from 'react'
import { PencilLine, X } from 'lucide-react'
import { useLocation } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { createPage } from '@/lib/journalService'
import { textToNoteBody } from '@/components/my-work/studentNoteText'

type Draft={text:string;path:string}
export function StudentTools({actorId,go,chat,schedule}:{actorId:string;schedule:boolean;go:(path:string)=>void;chat:boolean}){
  const key='lsatu.quicknote.'+actorId
  const loc=useLocation()
  const client=useQueryClient()
  const trigger=useRef<HTMLButtonElement>(null)
  const saving=useRef(false)
  const [open,setOpen]=useState(false)
  const [saved,setSaved]=useState('')
  const [draft,setDraft]=useState<Draft>(()=>{
    try{
      const stored=JSON.parse(sessionStorage.getItem(key)||'null')
      if(typeof stored?.text==='string'&&typeof stored.path==='string')return stored
    }catch{/* A fresh draft is still available. */}
    return {text:'',path:''}
  })
  const [error,setError]=useState('')
  const [pending,setPending]=useState(false)
  function update(text:string){
    const next={text,path:text?draft.path||loc.pathname:''}
    setDraft(next)
    setSaved('')
    try{sessionStorage.setItem(key,JSON.stringify(next));setError('')}
    catch{setError('Copy your draft before leaving this page.')}
  }
  function close(){setOpen(false);setSaved('');trigger.current?.focus()}
  async function save(){
    if(!draft.text.trim()||saving.current)return
    saving.current=true
    setPending(true)
    try{
      const page=await createPage({expectedOwnerId:actorId,title:draft.text.trim().split('\n')[0].slice(0,64),
        body:textToNoteBody(draft.text),properties:{origin:'my_work_note',source:draft.path}})
      if (page.user_id !== actorId) throw new Error('Account changed')
      // An older request can finish after the student has reopened the editor.
      try {
        if (sessionStorage.getItem(key) === JSON.stringify(draft)) sessionStorage.removeItem(key)
      } catch { /* The saved copy is confirmed. Leave recovery data intact. */ }
      setDraft({text:'',path:''})
      setError('')
      setSaved(page.id)
      void client.invalidateQueries({queryKey:['my-work','student-notes',actorId]})
    }catch{setError('Could not confirm the save. Check your notes before trying again.')}
    finally{saving.current=false;setPending(false)}
  }
  return <div className="s-tools">
    <button ref={trigger} className="s-pencil" aria-label="Quick note and shortcuts" aria-expanded={open} onClick={open?close:()=>setOpen(true)}><PencilLine size={17}/></button>
    {schedule&&<button className="s-mobile-action" onClick={()=>{close();go('/schedule')}}>Schedule</button>}
    <button className="s-mobile-action" onClick={()=>{close();go('/my-work/notes?view=mine')}}>Saved</button>
    {open&&<section aria-label="Quick note" onKeyDown={e=>{if(e.key==='Escape')close()}}>
      <header>Quick note<button aria-label="Close quick note" onClick={close}><X size={18}/></button></header>
      <textarea aria-label="Quick note" autoFocus disabled={pending} value={draft.text} onChange={e=>update(e.target.value)}/>
      {saved?<button onClick={()=>{close();go('/my-work/notes?view=mine&note='+encodeURIComponent(saved))}}>Saved. Open note</button>:
        <button className="s-save" onClick={save} disabled={!draft.text.trim()||pending}>{pending?'Saving…':'Save note'}</button>}
      {error&&<p role="alert">{error}</p>}
      <footer><button onClick={()=>{close();go('/my-work/notes?view=mine')}}>Saved</button>
        {chat&&<button onClick={()=>{close();go('/inbox')}}>Messages</button>}{schedule&&<button onClick={()=>{close();go('/schedule')}}>Schedule</button>}</footer>
    </section>}
  </div>
}
