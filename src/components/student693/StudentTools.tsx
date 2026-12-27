import './tools.css'
import { lazy, Suspense, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { ArrowUpRight, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, GripHorizontal, MessagesSquare, NotebookPen, X } from 'lucide-react'
import { useLocation } from 'react-router-dom'
import { ErrorBoundary } from '@/components/common/ErrorBoundary'
import { personalNotesPath } from '@/components/my-work/personalNotes'
import { NotesPanel } from './NotesPanel'
import { openToolEvent, type StudentTool } from './openTool'
import { ToolbarPlacement } from './ToolbarPlacement'
import { useDefaultSpot, type ToolbarPosition } from './toolbarPosition'
import { useQuickNote } from './useQuickNote'

const TeacherConversation = lazy(() => import('@/components/inbox/TeacherConversation').then(m => ({ default: m.TeacherConversation })))
const SchedulePanel = lazy(() => import('./SchedulePanel').then(m => ({ default: m.SchedulePanel })))

const pages: Record<StudentTool, { title: string; link: string; path: string }> = {
  notes: { title: 'Notes', link: 'All notes', path: personalNotesPath },
  messages: { title: 'Messages', link: 'Full inbox', path: '/inbox' },
  schedule: { title: 'Schedule', link: 'Full schedule', path: '/schedule' },
}

/** Quick actions that stay with the student on every page. Each one opens here and links to its own page. */
export function StudentTools({actorId,go,chat,schedule,unread=0}:{actorId:string;schedule:boolean;go:(path:string)=>void;chat:boolean;unread?:number}){
  const onInbox=useLocation().pathname.startsWith('/inbox')
  const positionKey = 'lsatu.toolbar.position.' + actorId
  const usual = useDefaultSpot()
  const [placed,setPosition] = useState<ToolbarPosition|null>(()=>{
    try {
      const p = JSON.parse(localStorage.getItem(positionKey) ?? 'null')
      if (p && ['float','left','right'].includes(p.dock) && Number.isFinite(p.x) && Number.isFinite(p.y)) return p
    } catch { /* Use the default position. */ }
    return null
  })
  const position = placed ?? usual
  const [placing,setPlacing] = useState(false)
  const grip = useRef<HTMLButtonElement>(null)
  const drag = useRef<{x:number;y:number;dx:number;dy:number}|null>(null)
  const moved = useRef(false)
  function place(next:ToolbarPosition,save=true){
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

  const note=useQuickNote(actorId)
  const [collapsed,setCollapsed] = useState(false)
  const [tool,setTool] = useState<StudentTool|null>(null)
  // The inbox page already shows this conversation. Two copies would share one typing channel.
  const shown = tool==='messages'&&onInbox ? null : tool
  const root = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLElement>(null)
  const opener = useRef<HTMLElement|null>(null)

  function open(next:StudentTool){
    opener.current = document.activeElement as HTMLElement|null
    setPlacing(false)
    setCollapsed(false)
    note.forgetSaved()
    setTool(next)
  }
  function close(){
    const button = root.current?.querySelector<HTMLElement>('[data-tool-button="'+tool+'"]')
    const from = opener.current
    setTool(null)
    ;(from?.isConnected && from!==document.body && !panel.current?.contains(from) ? from : button)?.focus()
  }
  function leave(path:string){ setTool(null); go(path) }

  useEffect(()=>{ if(onInbox) setTool(now=>now==='messages'?null:now) },[onInbox])
  // Notes put the cursor in the box. The others start at the top of the panel, so nothing pops a phone keyboard.
  useEffect(()=>{ if(shown&&shown!=='notes') panel.current?.focus() },[shown])
  useEffect(()=>{
    const answer=(e:Event)=>{
      const wanted=(e as CustomEvent<StudentTool>).detail
      if((wanted==='messages'&&(!chat||onInbox))||(wanted==='schedule'&&!schedule)||!root.current||getComputedStyle(root.current).display==='none')return
      e.preventDefault()
      open(wanted)
    }
    window.addEventListener(openToolEvent,answer)
    return ()=>window.removeEventListener(openToolEvent,answer)
  })

  const button=(id:StudentTool,label:string,icon:ReactNode,mark?:boolean)=><button type="button" data-tool-button={id} data-mark={mark||undefined}
    aria-label={label} aria-expanded={shown===id} aria-haspopup="dialog" onClick={()=>shown===id?close():open(id)}>
    {icon}<span className="s-tip" aria-hidden="true">{pages[id].title}</span></button>

  // Minimized, the toolbar is a tab on the edge it was tucked into. The arrows point the way it will move.
  const [Tuck,Open] = position.dock==='right' ? [ChevronRight,ChevronLeft] : position.dock==='left' ? [ChevronLeft,ChevronRight] : [ChevronDown,ChevronUp]
  const waiting = chat&&!onInbox ? unread : 0

  return <div ref={root} className="s-tools" data-collapsed={collapsed} role="group" aria-label="Quick actions"
    data-dock={position.dock} data-upper={position.y<.5} data-low={position.dock==='float'&&position.y>=.85}
    style={{"--dock-x":position.x*100+"vw","--dock-y":position.y*100+"dvh"} as CSSProperties}
    onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setPlacing(false)}}
    onKeyDown={e=>{
      // Escape inside a dialog opened from here closes that dialog, not the panel under it.
      if(e.key!=='Escape'||e.defaultPrevented||(e.target as Element).closest('dialog'))return
      if(placing){setPlacing(false);grip.current?.focus()}
      else if(shown)close()
    }}>
    <button ref={grip} type="button" className="s-grip" aria-label="Move toolbar"
      aria-expanded={placing}
      onClick={e=>{if(!e.detail||!moved.current){setTool(null);setPlacing(!placing)}}}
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
    ><GripHorizontal size={17}/>{!placing&&<span className="s-tip" aria-hidden="true">Move</span>}</button>
    {placing&&<ToolbarPlacement position={position} onPlace={next=>{place(next);setPlacing(false);grip.current?.focus()}}/>}
    {button('notes',note.text?'Notes, unsaved note':'Notes',<NotebookPen size={18}/>,!!note.text)}
    {chat&&!onInbox&&button('messages',unread?'Messages, '+unread+' unread':'Messages',<MessagesSquare size={18}/>,unread>0)}
    {schedule&&button('schedule','Schedule',<CalendarDays size={18}/>)}
    <button type="button" className="s-minimize" aria-expanded={!collapsed}
      aria-label={collapsed?'Show tools'+(waiting?', '+waiting+' unread':note.text?', unsaved note':''):'Minimize tools'} onClick={()=>{setPlacing(false);setTool(null);setCollapsed(!collapsed)}}>
      {collapsed?<>
        {waiting>0?<span className="s-tab-count">{waiting>9?'9+':waiting}</span>:note.text&&<span className="s-tab-mark"/>}
        <span className="s-tab-word">Tools</span><Open size={17} strokeWidth={2.25} aria-hidden="true"/>
      </>:<><Tuck size={18} aria-hidden="true"/><span className="s-tip" aria-hidden="true">Minimize</span></>}
    </button>

    {shown&&<section ref={panel} className="s-tool-panel" data-tool={shown} role="dialog" aria-labelledby="s-tool-title" tabIndex={-1}>
      <header>
        <h2 id="s-tool-title">{pages[shown].title}</h2>
        <button type="button" className="s-tool-page" onClick={()=>leave(pages[shown].path)}>{pages[shown].link}<ArrowUpRight size={15} aria-hidden="true"/></button>
        <button type="button" className="s-tool-close" aria-label={'Close '+pages[shown].title.toLowerCase()} onClick={close}><X size={18}/></button>
      </header>
      <ErrorBoundary key={shown} fallback={<p className="s-tool-status" role="alert">This did not open. Use the {pages[shown].link.toLowerCase()} link above.</p>}>
        <Suspense fallback={<p className="s-tool-status" role="status">Loading…</p>}>
          {shown==='notes'?<NotesPanel actorId={actorId} note={note} go={leave}/>
            :shown==='messages'?<div className="s-tool-chat"><TeacherConversation actorId={actorId}/></div>
            :<SchedulePanel go={leave}/>}
        </Suspense>
      </ErrorBoundary>
    </section>}
  </div>
}
