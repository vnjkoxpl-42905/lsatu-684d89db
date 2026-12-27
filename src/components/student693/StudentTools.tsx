import { useRef, useState, type CSSProperties } from 'react'
import { PencilLine, X, Bookmark, CalendarDays, GripHorizontal, MessagesSquare, Minus, PanelRightOpen } from 'lucide-react'
import { useLocation } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { personalNotePath, personalNotesPath, quickNoteSource } from '@/components/my-work/personalNotes'
import { createPage, type JournalPage } from '@/lib/journalService'
import { textToNoteBody } from '@/components/my-work/studentNoteText'

type Draft={text:string;path:string}
export function StudentTools({actorId,go,chat,schedule}:{actorId:string;schedule:boolean;go:(path:string)=>void;chat:boolean}){
  const key='lsatu.quicknote.'+actorId
  const loc=useLocation()
  type Dock = 'float' | 'left' | 'right'
  type Position = { dock: Dock; x: number; y: number }
  const positionKey = 'lsatu.toolbar.position.' + actorId
  const [position,setPosition] = useState<Position>(()=>{
    try {
      const p = JSON.parse(localStorage.getItem(positionKey) ?? 'null')
      if (p && ['float','left','right'].includes(p.dock) && Number.isFinite(p.x) && Number.isFinite(p.y)) return p
    } catch { /* Use the default position. */ }
    return {dock:'float',x:.5,y:1}
  })
  const [placing,setPlacing] = useState(false)
  const grip = useRef<HTMLButtonElement>(null)
  const drag = useRef<{x:number;y:number;dx:number;dy:number}|null>(null)
  const moved = useRef(false)
  function place(next:Position,save=true){
    setPosition(next)
    if(save){
      try { localStorage.setItem(positionKey,JSON.stringify(next)) } catch { /* Keep it here for this visit. */ }
    }
  }
  function move(x:number,y:number,save:boolean){
    const dock = x < 45 ? 'left' : x > window.innerWidth-45 ? 'right' : 'float'
    place({dock,x:Math.max(0,Math.min(1,x/window.innerWidth)),y:Math.max(0,Math.min(1,y/window.innerHeight))},save)
  }
  function moveGrip(x:number,y:number,save:boolean){
    const d=drag.current
    if(!d)return
    const snap=x<36||x>window.innerWidth-36
    move(snap?x:Math.max(46,Math.min(window.innerWidth-46,x+d.dx)),y+d.dy,save)
  }
  const client=useQueryClient()
  const trigger=useRef<HTMLButtonElement>(null)
  const saving=useRef(false)
  const [collapsed,setCollapsed] = useState(false)
  const [open,setOpen]=useState(false)
  const [saved,setSaved]=useState<JournalPage | null>(null)
  const [draft,setDraft]=useState<Draft>(()=>{
    try{
      const stored=JSON.parse(sessionStorage.getItem(key)||'null')
      if(typeof stored?.text==='string'&&typeof stored.path==='string')return stored
    }catch{/* A fresh draft is still available. */}
    return {text:'',path:''}
  })
  const source = quickNoteSource(draft.text.trim() ? draft.path : loc.pathname + loc.search)
  const [error,setError]=useState('')
  const [pending,setPending]=useState(false)
  function update(text:string){
    const next={text,path:text.trim() ? source?.href ?? '' : ''}
    setDraft(next)
    setSaved(null)
    try{sessionStorage.setItem(key,JSON.stringify(next));setError('')}
    catch{setError('Copy your draft before leaving this page.')}
  }
  function close(){setOpen(false);setSaved(null);trigger.current?.focus()}
  async function save(){
    if(!draft.text.trim()||saving.current)return
    saving.current=true
    setPending(true)
    try{
      const page=await createPage({expectedOwnerId:actorId,title:Array.from(draft.text.trim().split('\n')[0]).slice(0,64).join(''),
        body:textToNoteBody(draft.text),properties:{origin:'my_work_note',quickNote:true,source:source?.href ?? ''}})
      if (page.user_id !== actorId) throw new Error('Account changed')
      // An older request can finish after the student has reopened the editor.
      try {
        if (sessionStorage.getItem(key) === JSON.stringify(draft)) sessionStorage.removeItem(key)
      } catch { /* The saved copy is confirmed. Leave recovery data intact. */ }
      setDraft({text:'',path:''})
      setError('')
      setSaved(page)
      const queryKey = ['my-work','student-notes',actorId]
      // Do not seed a never-loaded notebook with only one page.
      client.setQueryData<JournalPage[]>(queryKey, old => old && [page, ...old.filter(item=>item.id!==page.id)])
      void client.invalidateQueries({queryKey})
    }catch{setError('Could not confirm the save. Check your notes before trying again.')}
    finally{saving.current=false;setPending(false)}
  }
  return <div className="s-tools" data-draft={!!draft.text} data-collapsed={collapsed} role="group" aria-label="Quick actions"
    data-dock={position.dock} data-upper={position.y<.5}
    style={{"--dock-x":position.x*100+"vw","--dock-y":position.y*100+"dvh"} as CSSProperties}
    onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setPlacing(false)}}
    onKeyDown={e=>{if(placing&&e.key==='Escape'){setPlacing(false);grip.current?.focus()}}}>
    <button ref={grip} type="button" className="s-grip" aria-label="Move toolbar" title="Drag or choose a position"
      aria-expanded={placing}
      onClick={e=>{if(!e.detail||!moved.current){setOpen(false);setPlacing(!placing)}}}
      onPointerDown={e=>{
        if(!e.isPrimary||e.button!==0)return
        moved.current=false
        const rect=e.currentTarget.parentElement!.getBoundingClientRect()
        drag.current={x:e.clientX,y:e.clientY,dx:rect.left+rect.width/2-e.clientX,dy:rect.top+rect.height/2-e.clientY}
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={e=>{
        const d=drag.current
        if(!d||!e.isPrimary||(!moved.current&&Math.hypot(e.clientX-d.x,e.clientY-d.y)<5))return
        moved.current=true
        setOpen(false)
        setPlacing(false)
        moveGrip(e.clientX,e.clientY,false)
      }}
      onPointerUp={e=>{if(e.isPrimary&&moved.current)moveGrip(e.clientX,e.clientY,true)}}
      onLostPointerCapture={()=>{drag.current=null}}
      onKeyDown={e=>{
        if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))return
        e.preventDefault()
        const rect=e.currentTarget.parentElement!.getBoundingClientRect()
        const x=rect.left+rect.width/2, y=rect.top+rect.height/2
        if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
          const side=e.key==='ArrowLeft'?'left':'right'
          place({dock:position.dock==='float'||position.dock===side?side:'float',x:.5,y:y/window.innerHeight})
        }else move(x,y+(e.key==='ArrowUp'?-24:24),true)
      }}
    ><GripHorizontal size={17}/></button>
    {placing&&<div className="s-placement" role="group" aria-label="Toolbar position">
      {(['left','float','right'] as const).map(dock=><button type="button" key={dock} aria-pressed={position.dock===dock}
        onClick={()=>{place({dock,x:.5,y:dock==='float'?1:.6});setPlacing(false);grip.current?.focus()}}>
        {dock==='float'?'Float':dock==='left'?'Dock left':'Dock right'}
      </button>)}
    </div>}
    <button ref={trigger} type="button" className="s-pencil" aria-label="Quick note"
      title="Quick note" aria-expanded={open}
      onClick={()=>{setPlacing(false);if(open)close();else setOpen(true)}}><PencilLine size={18}/></button>
    {chat&&<button className="s-desktop-action" aria-label="Open messages" title="Messages" onClick={()=>{close();go('/inbox')}}><MessagesSquare size={18}/></button>}
    {schedule&&<button className="s-desktop-action" aria-label="Open schedule" title="Schedule" onClick={()=>{close();go('/schedule')}}><CalendarDays size={18}/></button>}
    <button className="s-desktop-action" aria-label="Saved notes" title="Personal notes" onClick={()=>{close();go(personalNotesPath)}}><Bookmark size={18}/></button>
    <button className="s-minimize" aria-expanded={!collapsed} title={collapsed?'Show quick actions':'Minimize quick actions'}
      aria-label={collapsed?'Show quick actions':'Minimize quick actions'} onClick={()=>{setPlacing(false);setOpen(false);setCollapsed(!collapsed)}}>
      {collapsed?<PanelRightOpen size={18}/>:<Minus size={18}/>}
    </button>

    {open&&<section className="s-quick-note" aria-label="Quick note" onKeyDown={e=>{
      if(e.key==='Escape')close()
      if(e.key==='Enter' && (e.ctrlKey||e.metaKey) && !e.nativeEvent.isComposing){
        e.preventDefault()
        void save()
      }
    }}>
      <header>Quick note<button type="button" aria-label="Close quick note" onClick={close}><X size={18}/></button></header>
      {saved ? <>
        <p role="status" className="s-note-confirm">Saved to Personal notes</p>
        <p className="s-note-title">{saved.title}</p>
        <div className="s-note-actions">
          <button type="button" onClick={()=>setSaved(null)}>New note</button>
          <button type="button" autoFocus className="s-save" onClick={()=>{close();go(personalNotePath(saved.id))}}>Open note</button>
        </div>
      </> : <>
        <div className="s-note-destination" id="quick-note-destination">My Work <span aria-hidden="true">›</span> <button type="button" onClick={()=>{close();go(personalNotesPath)}}>Personal notes</button></div>
        <textarea aria-label="Quick note" aria-describedby="quick-note-destination" autoFocus readOnly={pending}
          placeholder="What do you want to remember or ask at your next lesson?"
          value={draft.text} onChange={e=>update(e.target.value)}/>
        {error&&<p role="alert">{error}</p>}
        <div className="s-note-actions">
          <span>{source ? 'From ' + source.label : ''}</span>
          <button type="button" className="s-save" aria-keyshortcuts="Control+Enter Meta+Enter" title="Save note (Ctrl or ⌘ + Enter)" onClick={save} disabled={!draft.text.trim()||pending}>{pending?'Saving…':'Save note'}</button>
        </div>
      </>}
    </section>}
  </div>
}
