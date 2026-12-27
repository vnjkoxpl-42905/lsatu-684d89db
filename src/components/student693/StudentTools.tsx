import './tools.css'
import { lazy, Suspense, useEffect, useRef, useState, type CSSProperties } from 'react'
import { ArrowUpRight, Ellipsis, GripHorizontal, GripVertical, Minus, X } from 'lucide-react'
import { useLocation } from 'react-router-dom'
import { ErrorBoundary } from '@/components/common/ErrorBoundary'
import { personalNotesPath } from '@/components/my-work/personalNotes'
import { DeskIcon } from './DeskIcon'
import { NotesPanel } from './NotesPanel'
import { openToolEvent, type StudentTool } from './openTool'
import { Tip, TipGroup } from './Tip'
import { ToolbarPlacement } from './ToolbarPlacement'
import { nextSpot, readSpot, useDefaultSpot, type Dock, type ToolbarPosition } from './toolbarPosition'
import { acrossPage, useMagnet } from './useMagnet'
import { useQuickNote } from './useQuickNote'

const TeacherConversation = lazy(() => import('@/components/inbox/TeacherConversation').then(m => ({ default: m.TeacherConversation })))
const SchedulePanel = lazy(() => import('./SchedulePanel').then(m => ({ default: m.SchedulePanel })))

const pages: Record<StudentTool, { title: string; tip: string; link: string; path: string }> = {
  notes: { title: 'Notes', tip: 'Write one without leaving this page', link: 'All notes', path: personalNotesPath },
  messages: { title: 'Messages', tip: 'Talk to Joshua from here', link: 'Full inbox', path: '/inbox' },
  schedule: { title: 'Schedule', tip: 'Sessions and due dates', link: 'Full schedule', path: '/schedule' },
}

/** Quick actions that stay with the student on every page. Each one opens here and links to its own page. */
export function StudentTools({actorId,go,chat,schedule,unread=0}:{actorId:string;schedule:boolean;go:(path:string)=>void;chat:boolean;unread?:number}){
  const onInbox=useLocation().pathname.startsWith('/inbox')
  const positionKey = 'lsatu.toolbar.position.' + actorId
  const usual = useDefaultSpot()
  const [placed,setPlaced] = useState<ToolbarPosition|null>(()=>{
    try { return readSpot(localStorage.getItem(positionKey)) } catch { return null }
  })
  const spot = placed ?? usual
  // The edge it is being held towards. The page keeps its own layout until the toolbar is let go.
  const [aimed,setAimed] = useState<Dock|null>(null)
  const dock = aimed ?? spot.dock
  const [placing,setPlacing] = useState(false)
  const grip = useRef<HTMLButtonElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const magnet = useMagnet(root,spot,{
    aim:next=>{ setPlacing(false); setAimed(next) },
    land:next=>{
      setAimed(null)
      setPlaced(next)
      try { localStorage.setItem(positionKey,JSON.stringify(next)) } catch { /* Keep it here for this visit. */ }
    },
  })

  const note=useQuickNote(actorId)
  const [collapsed,setCollapsed] = useState(false)
  const [tool,setTool] = useState<StudentTool|null>(null)
  // The inbox page already shows this conversation. Two copies would share one typing channel.
  const shown = tool==='messages'&&onInbox ? null : tool
  const panel = useRef<HTMLElement>(null)
  const opener = useRef<HTMLElement|null>(null)

  function open(next:StudentTool){
    opener.current = document.activeElement as HTMLElement|null
    note.forgetSaved()
    magnet.change(()=>{ setPlacing(false); setTool(next) })
  }
  function close(){
    const from = opener.current, inside = panel.current?.contains(from)
    magnet.change(()=>setTool(null))
    const button = root.current?.querySelector<HTMLElement>('[data-tool-button="'+tool+'"]') ?? root.current?.querySelector<HTMLElement>('[data-tool-button]')
    ;(from?.isConnected && from!==document.body && !inside ? from : button)?.focus()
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

  const waiting = chat&&!onInbox ? unread : 0
  // Minimized, it keeps the one action most likely to be wanted, by name. A panel opened from there brings the rest back with it.
  const small = collapsed&&!shown&&!placing
  const lead:StudentTool = waiting ? 'messages' : 'notes'
  const word = waiting ? (waiting>9?'9+':waiting)+(waiting===1?' new message':' new messages') : note.text ? 'Unsaved note' : 'Write a note'
  const side = dock==='bottom' ? 'top' : dock==='left' ? 'right' : 'left'
  const quiet = !!shown||placing||aimed!==null

  const button=(id:StudentTool,label:string,count=0,dot=false)=>small&&id!==lead ? null : <Tip key={id} label={small?word:pages[id].title} detail={small?undefined:pages[id].tip} side={side} gap={12} off={quiet||(small&&dock==='bottom')}>
    <button type="button" data-tool-button={id} data-lead={small||undefined}
      aria-label={small?word:label} aria-expanded={shown===id} aria-haspopup="dialog" onClick={()=>shown===id?close():open(id)}>
      <DeskIcon name={id} size={32}/>
      {small&&dock==='bottom'?<span className="s-lead">{word}</span>
        :count>0?<span className="s-badge" aria-hidden="true">{count>9?'9+':count}</span>:dot&&<span className="s-badge" data-dot aria-hidden="true"/>}
    </button>
  </Tip>
  const Grip = dock==='bottom' ? GripVertical : GripHorizontal

  return <TipGroup><div ref={root} className="s-tools" data-small={small} role="group" aria-label="Quick actions"
    data-dock={dock} data-rest={spot.dock} data-held={aimed!==null}
    style={{"--at-x":acrossPage(spot.x),"--at-y":spot.y*100+"dvh"} as CSSProperties}
    onPointerDown={magnet.grab}
    onBlur={e=>{if(placing&&!e.currentTarget.contains(e.relatedTarget))setPlacing(false)}}
    onKeyDown={e=>{
      // Escape inside a dialog opened from here closes that dialog, not the panel under it.
      if(e.key!=='Escape'||e.defaultPrevented||(e.target as Element).closest('dialog'))return
      if(placing){setPlacing(false);grip.current?.focus()}
      else if(shown)close()
    }}>
    <span className="s-slot" aria-hidden="true"/>
    {!small&&<Tip label="Move" detail="Drag it, or flick it to an edge" side={side} gap={12} off={quiet}>
      <button ref={grip} type="button" className="s-grip" aria-label="Move toolbar" aria-expanded={placing}
        onClick={()=>{setTool(null);setPlacing(!placing)}}
        onKeyDown={e=>{
          const across = e.key==='ArrowLeft'?-1:e.key==='ArrowRight'?1:0, down = e.key==='ArrowUp'?-1:e.key==='ArrowDown'?1:0
          if(!across&&!down)return
          e.preventDefault()
          if(across)magnet.send(nextSpot(spot,across))
          else if(spot.dock!=='bottom'){
            const rect=root.current!.getBoundingClientRect()
            magnet.send({...spot,y:Math.max(0,Math.min(1,(rect.top+rect.height/2+down*24)/window.innerHeight))})
          }
        }}><Grip size={17}/></button>
    </Tip>}
    {placing&&<ToolbarPlacement position={spot} onPlace={next=>{setPlacing(false);magnet.send(next);grip.current?.focus()}}/>}
    {button('notes',note.text?'Notes, unsaved note':'Notes',0,!!note.text)}
    {chat&&!onInbox&&button('messages',unread?'Messages, '+unread+' unread':'Messages',unread)}
    {schedule&&button('schedule','Schedule')}
    <Tip key="size" label={small?'Show all':'Minimize'} side={side} gap={12} off={quiet}>
      <button type="button" className="s-size" aria-expanded={!small} aria-label={small?'Show all quick actions':'Minimize toolbar'}
        onClick={()=>magnet.change(()=>{setPlacing(false);setTool(null);setCollapsed(!small)})}>{small?<Ellipsis size={19}/>:<Minus size={17}/>}</button>
    </Tip>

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
  </div></TipGroup>
}
