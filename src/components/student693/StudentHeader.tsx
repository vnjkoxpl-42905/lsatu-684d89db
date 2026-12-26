import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { ArrowUpRight, Menu, MessagesSquare, Moon, Search, Sun, UserRound, X } from 'lucide-react'
import QuestionFinder, { type QuestionFinderHandle } from '@/components/questionfinder/QuestionFinder'
import { READING_CENTER_PATH } from '@/lib/readingCenterAccess'
import { useQuery } from '@tanstack/react-query'
import { listPages } from '@/lib/journalService'
import { StudentTools } from './StudentTools'

export type Entry = { id:string; label:string; active?:boolean; onClick:()=>void; onPrefetch?:()=>void; count?:number }
type Props = {
  teacher?:boolean
  items: Entry[]; index:Entry[]; actorId?:string; notesAllowed:boolean; name:string; reading:boolean; chat:boolean; drill:boolean
  unread:number; bell:ReactNode; dark:boolean; onTheme:()=>void; onSignOut:()=>void; go:(path:string)=>void
}

export function StudentHeader({teacher=false, items, index, actorId, notesAllowed, name, reading, chat, drill, unread, bell, dark, onTheme, onSignOut, go}:Props) {
  const location=useLocation()
  const dialog=useRef<HTMLDialogElement>(null)
  const finder=useRef<QuestionFinderHandle>(null)
  const [panel,setPanel]=useState<'search'|'menu'|'profile'>('menu')
  const [query,setQuery]=useState('')
  const open=useCallback((next:typeof panel) => {
    setPanel(next)
    setQuery('')
    if (!dialog.current?.open) dialog.current?.showModal()
    if(next==='search')dialog.current?.querySelector('input')?.focus()
  },[])
  function close(){ if(dialog.current?.open) dialog.current.close() }
  useEffect(()=>{close()},[location.key])
  useEffect(()=>{
    if(dialog.current?.open) dialog.current.querySelector<HTMLElement>(panel==='search'?'input':'button')?.focus()
  },[panel])
  useEffect(()=>{
    function key(e:KeyboardEvent) {
      if(((e.key==='/'&&!e.altKey&&!e.metaKey&&!e.ctrlKey)||((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'))&&!e.defaultPrevented&&
        !(e.target as Element)?.closest?.('input,textarea,select,[contenteditable=true],[role=dialog],dialog')&&
        !document.querySelector('dialog[open],[role=dialog][data-state=open]')){
        e.preventDefault()
        if(teacher && drill) finder.current?.open()
        else open('search')
      }
    }
    document.addEventListener('keydown',key)
    return ()=>document.removeEventListener('keydown',key)
  },[open,teacher,drill])
  const searchNotes = useQuery({
    queryKey: ['my-work','student-notes',actorId],
    queryFn: listPages,
    enabled: panel === 'search' && !!actorId && notesAllowed,
    staleTime: 60_000,
  })
  const personal: Entry[] = actorId && notesAllowed ? (searchNotes.data ?? [])
    .filter(page => page.user_id === actorId && page.type === 'doc' && !page.is_archived)
    .map(page => ({
      id:'personal:'+page.id, label:'Personal note · '+(page.title || 'Untitled'),
      onClick:()=>go('/my-work/notes?view=mine&note='+encodeURIComponent(page.id)),
    })) : []
  const routes=[...items]
  if(reading) routes.splice(2,0,{id:'reading',label:'Reading Center',onClick:()=>go(READING_CENTER_PATH)})
  const primary=teacher?['home','workspace','students','practice','whiteboard']:['home','my-work','reading','practice','analytics','schedule']
  const account={id:'account',label:'Account',onClick:()=>go('/classroom/account')}
  const inbox={id:'inbox',label:'Messages',onClick:()=>go('/inbox')}
  const options=[...routes,...(chat?[inbox]:[]),account,{id:'layout',label:'Layout settings',onClick:()=>go('/classroom/account?section=layout')}]
  const filtered=(panel==='search'?[...options,...index,...personal]:options).filter(x=>query.trim().toLowerCase().split(/\s+/).every(q=>x.label.toLowerCase().includes(q)))
  const button=(x:Entry)=><button type="button" key={x.id} aria-current={x.active?'page':undefined} onClick={()=>{close();x.onClick()}}
    onFocus={x.onPrefetch} onPointerEnter={x.onPrefetch} aria-label={x.id==='reading'?'Reading Center':undefined} data-id={x.id}>{x.label}{x.id==='reading'&&<ArrowUpRight size={14} aria-hidden/>}
    {!!x.count&&<span className="s-count">{x.count}{x.id==='students'&&<span className="sr-only"> new student signups</span>}</span>}</button>
  return <>
    <header className="s-mast">
      <button className="s-logo" onClick={()=>go('/classroom')}>LSAT U</button>
      <nav aria-label={teacher?'Teacher navigation':'Student navigation'}>{primary.map(id=>routes.find(r=>r.id===id)).filter(Boolean).map(button)}
        <button className="s-more" onClick={()=>open('menu')}><Menu size={16}/>Menu</button>
      </nav>
      <div className="s-actions">
        <button aria-label="Search LSAT U" className="s-search" onClick={()=>open('search')}><Search size={18}/><span>Search LSAT U</span></button>
        {chat&&<button aria-label={unread?'Messages, '+unread+' unread':'Messages'} className="s-mail" onClick={inbox.onClick} aria-current={location.pathname.startsWith('/inbox')?'page':undefined}><MessagesSquare size={19}/>{unread>0&&<i/>}</button>}
        {bell}
        <button className="s-account" aria-label="Account and menu" onClick={()=>open('profile')}>{teacher?<span aria-hidden="true" className="teacher-monogram">U</span>:<UserRound size={19}/>}</button>
      </div>
    </header>
    <dialog className="s-panel" aria-labelledby="s-panel-title" ref={dialog} onClose={()=>{setPanel('menu');setQuery('')}} onClick={e=>{if(e.target===dialog.current)close()}}>
      <section>
        <header><h2 id="s-panel-title">{panel==='search'?'Search LSAT U':panel==='profile'?name:'Menu'}</h2>
          <button aria-label="Close" onClick={close}><X size={18}/></button></header>
        {panel==='search'&&<input type="search" aria-label="Search LSAT U" value={query} placeholder={teacher?'Find a page or teaching tool':'Find a page, assignment or note'} onChange={e=>setQuery(e.target.value)}/>}
        <div className="s-results">
          {panel==='search'&&drill&&<button onClick={()=>{close();finder.current?.open()}}><Search size={17}/>Find a PrepTest question</button>}
          {filtered.map(button)}
          {panel==='search'&&notesAllowed&&searchNotes.isLoading&&<p role="status">Looking for personal notes…</p>}
          {panel==='search'&&notesAllowed&&searchNotes.isError&&<button onClick={()=>void searchNotes.refetch()}>Could not load personal notes. Try again</button>}
          {!filtered.length&&!searchNotes.isLoading&&<p>{teacher?'No matching pages or teaching tools.':'No matching pages, assignments or notes.'}</p>}
          {panel!=='search'&&<>
            <button onClick={onTheme}>{dark?<Sun size={18}/>:<Moon size={18}/>}Use {dark?'light':'dark'} mode</button>
            <button onClick={()=>{close();onSignOut()}}>Sign out</button>
          </>}
        </div>
      </section>
    </dialog>
    {drill&&<QuestionFinder key={actorId} ref={finder} hideTrigger enabled actorId={actorId} returnTo={location.pathname+location.search}/>}
    {notesAllowed&&actorId&&<StudentTools key={actorId} actorId={actorId} go={go} chat={chat} schedule={items.some(x=>x.id==='schedule')}/>}
  </>
}
