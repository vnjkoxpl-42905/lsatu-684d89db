import { useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { ArrowUpRight, MessagesSquare, Search, UserRound, X } from 'lucide-react'
import QuestionFinder, { type QuestionFinderHandle } from '@/components/questionfinder/QuestionFinder'
import { READING_CENTER_PATH } from '@/lib/readingCenterAccess'
import { useQuery } from '@tanstack/react-query'
import { noteContext, noteSearchText, personalNotePath } from '@/components/my-work/personalNotes'
import { listPages } from '@/lib/journalService'
import { StudentTools } from './StudentTools'
import { TeacherTools } from './TeacherTools'
import { groupSearch } from './searchGroups'
import { PagesMenu, ProfileMenu } from './HeaderMenus'
import { NavPeek } from './NavPeek'
import type { Peek } from './navPeeks'
import { Tip, TipGroup } from './Tip'
import { tourPath } from './tourStops'

export type Entry = { id:string; label:string; active?:boolean; onClick:()=>void; onPrefetch?:()=>void; count?:number
  /** What tells two results with the same name apart, such as a due date. */
  detail?:string; searchText?:string }
type Props = {
  teacher?:boolean
  items: Entry[]; index:Entry[]; actorId?:string; notesAllowed:boolean; name:string; email?:string; reading:boolean; chat:boolean; drill:boolean
  unread:number; bell:ReactNode; dark:boolean; onTheme:()=>void; onSignOut:()=>void; go:(path:string)=>void
  /** The pages inside each link of the bar, shown on hover, and the open work that comes first. */
  peeks?:Record<string,Peek>; nextWork?:Entry[]
}
const noPeeks:Record<string,Peek>={}

export function StudentHeader({teacher=false, items, index, actorId, notesAllowed, name, email, reading, chat, drill, unread, bell, dark, onTheme, onSignOut, go, peeks=noPeeks, nextWork=[]}:Props) {
  const location=useLocation()
  const dialog=useRef<HTMLDialogElement>(null)
  const finder=useRef<QuestionFinderHandle>(null)
  const nav=useRef<HTMLElement>(null)
  const [searching,setSearching]=useState(false)
  const [menu,setMenu]=useState<'pages'|'profile'|null>(null)
  // What the bar is really showing. The stylesheets drop links as the window narrows, so ask the page
  // instead of repeating their widths here: a page can never be missing from both the bar and the menus.
  const [bar,setBar]=useState<string[]>([])
  const [query,setQuery]=useState('')
  const open=useCallback(() => {
    setSearching(true)
    setQuery('')
    if (!dialog.current?.open) dialog.current?.showModal()
    dialog.current?.querySelector('input')?.focus()
  },[])
  const readBar=useCallback(()=>{
    const seen=(el:Element|null)=>!!el&&getComputedStyle(el).display!=='none'
    const more=seen(nav.current?.querySelector('.s-more')??null)
    setBar([...nav.current?.querySelectorAll<HTMLElement>('[data-id]')??[]].filter(seen).map(el=>el.dataset.id!))
    // Widening the window can take the Menu button away while its menu is open.
    if(!more)setMenu(current=>current==='pages'?null:current)
  },[])
  const toggle=(which:'pages'|'profile')=>(next:boolean)=>{ if(next)readBar(); setMenu(next?which:null) }
  useEffect(()=>{
    if(!menu)return
    window.addEventListener('resize',readBar)
    return ()=>window.removeEventListener('resize',readBar)
  },[menu,readBar])
  function close(){ if(dialog.current?.open) dialog.current.close() }
  useEffect(()=>{close();setMenu(null)},[location.key])
  useEffect(()=>{
    if(searching&&dialog.current?.open) dialog.current.querySelector('input')?.focus()
  },[searching])
  useEffect(()=>{
    function key(e:KeyboardEvent) {
      if(((e.key==='/'&&!e.altKey&&!e.metaKey&&!e.ctrlKey)||((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'))&&!e.defaultPrevented&&
        !(e.target as Element)?.closest?.('input,textarea,select,[contenteditable=true],[role=dialog],[role=menu],dialog')&&
        !document.querySelector('dialog[open],[role=dialog][data-state=open]')){
        e.preventDefault()
        if(teacher && drill) finder.current?.open()
        else open()
      }
    }
    document.addEventListener('keydown',key)
    return ()=>document.removeEventListener('keydown',key)
  },[open,teacher,drill])
  const searchNotes = useQuery({
    queryKey: ['my-work','student-notes',actorId],
    queryFn: listPages,
    enabled: searching && !!actorId && notesAllowed,
    staleTime: 60_000,
  })
  const personal: Entry[] = searching && actorId && notesAllowed ? (searchNotes.data ?? [])
    .filter(page => page.user_id === actorId && page.type === 'doc' && !page.is_archived)
    .map(page => ({
      id:'personal:'+page.id, label:page.title || 'Untitled note',
      detail:noteContext(page).detail, searchText:query.trim() ? noteSearchText(page) : undefined,
      onClick:()=>go(personalNotePath(page.id)),
    })) : []
  // Two student pages live inside another link: Practice opens full sections and tests, and Analytics is a
  // tab of Review. Listing them again would repeat what the bar already offers.
  const inside:Record<string,string>=teacher?{}:{testing:'practice',review:'analytics'}
  const covered=(id:string)=>items.some(item=>item.id===inside[id])
  const routes:Entry[]=items.map(item=>({...item,active:item.active||items.some(x=>x.active&&inside[x.id]===item.id)}))
  if(reading) routes.splice(2,0,{id:'reading',label:'Reading Center',onClick:()=>go(READING_CENTER_PATH)})
  const primary=teacher?['home','workspace','students','practice','whiteboard']:['home','my-work','reading','practice','testing','analytics','review','library','schedule'].filter(id=>!covered(id))
  const openAccount=()=>go('/classroom/account'), openLayout=()=>go('/classroom/account?section=layout')
  const account={id:'account',label:'Account',onClick:openAccount}
  const inbox={id:'inbox',label:'Messages',onClick:()=>go('/inbox')}
  const options=[...routes,...(chat?[inbox]:[]),account,{id:'layout',label:'Customize layout',onClick:openLayout}]
  const groups=searching?groupSearch([...options,...index,...personal],query):[]
  const elsewhere=routes.filter(route=>!bar.includes(route.id)&&!covered(route.id))
  // Arrow keys walk the results; Enter in the field opens the first one.
  function walk(e:ReactKeyboardEvent<HTMLElement>){
    if(e.defaultPrevented)return
    const rows=[...e.currentTarget.querySelectorAll<HTMLButtonElement>('.s-results button,.s-ask')]
    if(!rows.length)return
    const at=rows.indexOf(document.activeElement as HTMLButtonElement)
    const inField=document.activeElement?.tagName==='INPUT'
    if(e.key==='Enter'&&inField&&query.trim()){e.preventDefault();rows[0].click();return}
    if((e.key!=='ArrowDown'&&e.key!=='ArrowUp')||(!inField&&at<0))return
    e.preventDefault()
    if(e.key==='ArrowUp'&&at<=0)e.currentTarget.querySelector('input')?.focus()
    else rows[Math.min(rows.length-1,e.key==='ArrowDown'?at+1:at-1)].focus()
  }
  const button=(x:Entry)=><button type="button" key={x.id} aria-current={x.active?'page':undefined} onClick={()=>{close();x.onClick()}}
    onFocus={x.onPrefetch} onPointerEnter={x.onPrefetch} aria-label={x.id==='reading'?'Reading Center':undefined} data-id={x.id}>{x.detail?<span className="s-label">{x.label}</span>:x.label}{x.detail&&<small>{x.detail}</small>}{x.id==='reading'&&<ArrowUpRight size={14} aria-hidden/>}
    {!!x.count&&<span className="s-count">{x.count}{x.id==='students'&&<span className="sr-only"> new student signups</span>}</span>}</button>
  const names=Object.fromEntries(routes.map(route=>[route.id,route.label]))
  return <TipGroup>
    <NavPeek peeks={peeks} names={names} work={nextWork} nav={nav} go={go}>
    <header className="s-mast">
      <button className="s-logo" onClick={()=>go('/classroom')}>LSAT U</button>
      <nav ref={nav} aria-label={teacher?'Teacher navigation':'Student navigation'}>{primary.map(id=>routes.find(r=>r.id===id)).filter((x):x is Entry=>!!x).map(x=>x.id==='reading'
        ?<Tip key={x.id} label="Reading Center" detail="Articles, reading modes and reading goals">{button(x)}</Tip>:button(x))}
        <PagesMenu pages={elsewhere} teacher={teacher} onLayout={openLayout} open={menu==='pages'} onOpenChange={toggle('pages')}/>
      </nav>
      <div className="s-actions">
        <Tip label="Search" keys="/" detail={teacher?'Pages and teaching tools':'Pages, assignments and your notes'}>
          <button aria-label="Search LSAT U" className="s-search" onClick={open}><Search size={18}/><span>Search LSAT U</span></button></Tip>
        {chat&&<Tip label="Messages" detail={unread?unread+' unread':undefined}><button aria-label={unread?'Messages, '+unread+' unread':'Messages'} className="s-mail" onClick={inbox.onClick} aria-current={location.pathname.startsWith('/inbox')?'page':undefined}><MessagesSquare size={19}/>{unread>0&&<i/>}</button></Tip>}
        {bell}
        <ProfileMenu name={name} email={email} dark={dark} onTheme={onTheme} onAccount={openAccount} onLayout={openLayout} onSignOut={onSignOut}
          onTour={!teacher&&notesAllowed?()=>go(tourPath):undefined}
          open={menu==='profile'} onOpenChange={toggle('profile')}>
          <button type="button" className="s-account" aria-label="Account menu"><UserRound size={19}/></button>
        </ProfileMenu>
      </div>
    </header>
    </NavPeek>
    <dialog className="s-panel" aria-labelledby="s-panel-title" ref={dialog} onClose={()=>{setSearching(false);setQuery('')}} onClick={e=>{if(e.target===dialog.current)close()}}>
      <section onKeyDown={walk}>
        <header><h2 id="s-panel-title">Search LSAT U</h2>
          <button aria-label="Close" onClick={close}><X size={18}/></button></header>
        {searching&&<input type="search" aria-label="Search LSAT U" value={query} placeholder={teacher?'Find a page or teaching tool':'Find a page, assignment or note'} onChange={e=>setQuery(e.target.value)}/>}
        <div className="s-results">
          {groups.map(group=><div key={group.id} role="group" aria-labelledby={'s-group-'+group.id}>
            <h3 id={'s-group-'+group.id}>{group.title}</h3>{group.items.map(button)}</div>)}
          {searching&&notesAllowed&&searchNotes.isLoading&&<p role="status">Looking for personal notes…</p>}
          {searching&&notesAllowed&&searchNotes.isError&&<button onClick={()=>void searchNotes.refetch()}>Could not load personal notes. Try again</button>}
          {searching&&!groups.length&&!searchNotes.isLoading&&<p>{teacher?'No matching pages or teaching tools.':'No matching pages, assignments or notes.'}</p>}
        </div>
        {searching&&drill&&<button className="s-ask" onClick={()=>{const words=query.trim();close();finder.current?.open(words?{query:words}:undefined)}}><Search size={17} aria-hidden/>
          {query.trim()?<span className="s-label">Search PrepTest questions for “{query.trim()}”</span>:'Find a PrepTest question'}</button>}
      </section>
    </dialog>
    {drill&&<QuestionFinder key={'finder:'+actorId} ref={finder} hideTrigger enabled actorId={actorId} returnTo={location.pathname+location.search}/>}
    {teacher&&actorId&&<TeacherTools key={'tools:'+actorId} actorId={actorId} go={go} unread={unread}/>}
    {!teacher&&notesAllowed&&actorId&&<StudentTools key={'tools:'+actorId} actorId={actorId} go={go} chat={chat} unread={unread} schedule={items.some(x=>x.id==='schedule')}/>}
  </TipGroup>
}
