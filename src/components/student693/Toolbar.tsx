import './tools.css'
import { createContext, Suspense, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { ArrowUpRight, Ellipsis, GripHorizontal, GripVertical, Minus, X } from 'lucide-react'
import { ErrorBoundary } from '@/components/common/ErrorBoundary'
import { DeskIcon, type DeskIconName } from './DeskIcon'
import { openToolEvent } from './openTool'
import { Tip, TipGroup } from './Tip'
import { ToolbarPlacement } from './ToolbarPlacement'
import { nextSpot, readSpot, useDefaultSpot, type Dock, type ToolbarPosition } from './toolbarPosition'
import { acrossPage, useMagnet } from './useMagnet'

export type Tool = {
  id: string
  icon: DeskIconName
  title: string
  tip: string
  /** What a screen reader hears when it is more than the title, such as an unread count. */
  label?: string
  count?: number
  /** A small mark with no number, such as an unsaved note. */
  dot?: boolean
  /** The page behind the panel. */
  page?: { label: string; path: string }
  /** The panel puts the cursor somewhere itself. The others start at the top, so nothing pops a phone keyboard. */
  focuses?: boolean
  /** What the panel shows. Without one, the button does `onPress` and opens nothing here. */
  panel?: (leave: (path: string) => void) => ReactNode
  onPress?: (trigger: HTMLButtonElement) => void
}

// A page can contribute one shortcut while mounted, keeping its dialog and data on the page.
const PageTool = createContext<Tool | null>(null)
const RegisterPageTool = createContext<((tool: Tool | null) => void) | null>(null)

export function ToolbarScope({ children }: { children: ReactNode }) {
  const [tool, setTool] = useState<Tool | null>(null)
  return <RegisterPageTool.Provider value={setTool}>
    <PageTool.Provider value={tool}>{children}</PageTool.Provider>
  </RegisterPageTool.Provider>
}

export function ToolbarAction({ id, icon, title, label, tip, onPress }: Pick<Tool, 'id' | 'icon' | 'title' | 'label' | 'tip' | 'onPress'>) {
  const register = useContext(RegisterPageTool)
  useLayoutEffect(() => {
    if (!register) return
    register({ id, icon, title, label, tip, onPress })
    return () => register(null)
  }, [register, id, icon, title, label, tip, onPress])
  return null
}

/** The floating bar of quick actions, for students and teachers. Each tool opens over the page and links to its own page. */
export function Toolbar({ actorId, tools: baseTools, lead, go, onOpen }: {
  actorId: string
  tools: Tool[]
  /** The one action kept when the bar is minimized, and what it says. */
  lead: { id: string; word: string }
  go: (path: string) => void
  onOpen?: () => void
}) {
  const pageTool = useContext(PageTool)
  const tools = pageTool ? [...baseTools, pageTool] : baseTools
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

  const [collapsed,setCollapsed] = useState(false)
  const [tool,setTool] = useState<string|null>(null)
  // A tool can leave while its panel is open, as Messages does on the inbox page.
  const current = tools.find(x=>x.id===tool&&x.panel)
  const shown = current?.id ?? null
  const panel = useRef<HTMLElement>(null)
  const opener = useRef<HTMLElement|null>(null)

  function open(next:Tool, trigger?:HTMLButtonElement){
    if(!next.panel){
      if (!trigger || !next.onPress) return
      setPlacing(false)
      setTool(null)
      // Keep the trigger mounted when switching from a panel on a minimized bar.
      if (shown || placing) setCollapsed(false)
      next.onPress(trigger)
      return
    }
    opener.current = document.activeElement as HTMLElement|null
    onOpen?.()
    magnet.change(()=>{ setPlacing(false); setTool(next.id) })
  }
  function close(){
    const from = opener.current, inside = panel.current?.contains(from)
    magnet.change(()=>setTool(null))
    const button = root.current?.querySelector<HTMLElement>('[data-tool-button="'+tool+'"]') ?? root.current?.querySelector<HTMLElement>('[data-tool-button]')
    ;(from?.isConnected && from!==document.body && !inside ? from : button)?.focus()
  }
  function leave(path:string){ setTool(null); go(path) }

  const gone = tool!==null&&!shown
  useEffect(()=>{ if(gone) setTool(null) },[gone])
  const focuses = current?.focuses
  useEffect(()=>{ if(shown&&!focuses) panel.current?.focus() },[shown,focuses])
  useEffect(()=>{
    const answer=(e:Event)=>{
      const wanted=tools.find(x=>x.id===(e as CustomEvent<string>).detail)
      if(!wanted||!root.current||getComputedStyle(root.current).display==='none')return
      const trigger = root.current.querySelector<HTMLButtonElement>('[data-tool-button="'+wanted.id+'"]')
      if (!wanted.panel && !trigger) return
      e.preventDefault()
      open(wanted, trigger ?? undefined)
    }
    window.addEventListener(openToolEvent,answer)
    return ()=>window.removeEventListener(openToolEvent,answer)
  })

  // Minimized, it keeps the one action most likely to be wanted, by name. A panel opened from there brings the rest back with it.
  const small = collapsed&&!shown&&!placing
  const side = dock==='bottom' ? 'top' : dock==='left' ? 'right' : 'left'
  const quiet = !!shown||placing||aimed!==null

  const button=(x:Tool)=>small&&x.id!==lead.id ? null : <Tip key={x.id} label={small?lead.word:x.title} detail={small?undefined:x.tip} side={side} gap={12} off={quiet||(small&&dock==='bottom')}>
    <button type="button" data-tool-button={x.id} data-lead={small||undefined}
      aria-label={small?lead.word:x.label??x.title} aria-expanded={x.panel?shown===x.id:undefined} aria-haspopup="dialog" onClick={e=>shown===x.id?close():open(x,e.currentTarget)}>
      <DeskIcon name={x.icon} size={32}/>
      {small&&dock==='bottom'?<span className="s-lead">{lead.word}</span>
        :x.count?<span className="s-badge" aria-hidden="true">{x.count>9?'9+':x.count}</span>:x.dot&&<span className="s-badge" data-dot aria-hidden="true"/>}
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
    {tools.map(button)}
    <Tip key="size" label={small?'Show all':'Minimize'} side={side} gap={12} off={quiet}>
      <button type="button" className="s-size" aria-expanded={!small} aria-label={small?'Show all quick actions':'Minimize toolbar'}
        onClick={()=>magnet.change(()=>{setPlacing(false);setTool(null);setCollapsed(!small)})}>{small?<Ellipsis size={19}/>:<Minus size={17}/>}</button>
    </Tip>

    {current&&<section ref={panel} className="s-tool-panel" data-tool={current.id} role="dialog" aria-labelledby="s-tool-title" tabIndex={-1}>
      <header>
        <h2 id="s-tool-title">{current.title}</h2>
        {current.page&&<button type="button" className="s-tool-page" onClick={()=>leave(current.page!.path)}>{current.page.label}<ArrowUpRight size={15} aria-hidden="true"/></button>}
        <button type="button" className="s-tool-close" aria-label={'Close '+current.title.toLowerCase()} onClick={close}><X size={18}/></button>
      </header>
      <ErrorBoundary key={current.id} fallback={<p className="s-tool-status" role="alert">This did not open.{current.page&&' Use the '+current.page.label.toLowerCase()+' link above.'}</p>}>
        <Suspense fallback={<p className="s-tool-status" role="status">Loading…</p>}>{current.panel!(leave)}</Suspense>
      </ErrorBoundary>
    </section>}
  </div></TipGroup>
}
