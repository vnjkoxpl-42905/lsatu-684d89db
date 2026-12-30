import { useState, type ReactNode } from 'react'
import * as Menu from '@radix-ui/react-dropdown-menu'
import { ArrowUpRight, Compass, Menu as MenuIcon, Moon, Settings, Sun, UserRound } from 'lucide-react'
import type { Entry } from './StudentHeader'
import { Tip } from './Tip'

type OpenState = { open:boolean; onOpenChange:(open:boolean)=>void }

function Page({page}:{page:Entry}) {
  return <Menu.Item className="s-menu-item" aria-current={page.active?'page':undefined} onSelect={page.onClick} onFocus={page.onPrefetch}>
    <span>{page.label}</span>
    {!!page.count&&<span className="s-count">{page.count}{page.id==='students'&&<span className="sr-only"> new student signups</span>}</span>}
    {page.id==='reading'&&<ArrowUpRight size={15} aria-hidden="true"/>}
  </Menu.Item>
}

function Pages({title,pages}:{title?:string; pages:Entry[]}) {
  if(!pages.length)return null
  return <Menu.Group aria-label={title}>
    {title&&<Menu.Label className="s-menu-label">{title}</Menu.Label>}
    {pages.map(page=><Page key={page.id} page={page}/>)}
  </Menu.Group>
}

/** A closed door that opens when the row is highlighted. Both states are lucide's, so it sits with the other icons. */
function DoorMark() {
  return <svg className="s-door" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <g><path d="M18 20V6a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v14"/><path d="M2 20h20"/><path d="M14 12v.01"/></g>
    <g><path d="M13 4h3a2 2 0 0 1 2 2v14"/><path d="M2 20h3"/><path d="M13 20h9"/><path d="M10 12v.01"/>
      <path d="M13 4.562v16.157a1 1 0 0 1-1.242.97L5 20V5.562a2 2 0 0 1 1.515-1.94l4-1A2 2 0 0 1 13 4.561Z"/></g>
  </svg>
}

function Surface({children}:{children:ReactNode}) {
  return <Menu.Portal>
    <Menu.Content className="s-menu" align="end" sideOffset={8} collisionPadding={10} loop>{children}</Menu.Content>
  </Menu.Portal>
}

/** The avatar: who is signed in, and what belongs to their account. Pages never go here. */
export function ProfileMenu({name,email,dark,onTheme,onAccount,onLayout,onTour,onSignOut,open,onOpenChange,children}:OpenState&{
  name:string; email?:string; dark:boolean; onTheme:()=>void; onAccount:()=>void; onLayout:()=>void; onTour?:()=>void; onSignOut:()=>void; children:ReactNode
}) {
  // Closing the menu gives focus back to the avatar, which would open its tip over the page just chosen.
  const [used,setUsed]=useState(false)
  if(open&&!used)setUsed(true)
  const rest=()=>{ if(!open)setUsed(false) }
  return <Menu.Root open={open} onOpenChange={onOpenChange}>
    <Tip label="Your account" detail="Layout, light or dark, log out" align="end" off={open||used}><Menu.Trigger asChild onBlur={rest} onPointerLeave={rest}>{children}</Menu.Trigger></Tip>
    <Surface>
      <div className="s-menu-you"><strong>{name}</strong>{email&&<small title={email}>{email}</small>}</div>
      <Menu.Separator className="s-menu-rule"/>
      <Menu.Item className="s-menu-item" onSelect={onAccount}><UserRound size={18} aria-hidden="true"/><span>Account</span></Menu.Item>
      <Menu.Item className="s-menu-item" onSelect={onLayout}><Settings size={18} aria-hidden="true"/><span>Customize layout</span></Menu.Item>
      {onTour&&<Menu.Item className="s-menu-item" onSelect={onTour}><Compass size={18} aria-hidden="true"/><span>Take the tour</span></Menu.Item>}
      <Menu.RadioGroup className="s-menu-theme" aria-label="Appearance" value={dark?'dark':'light'} onValueChange={next=>{ if((next==='dark')!==dark)onTheme() }}>
        <Menu.RadioItem value="light" onSelect={e=>e.preventDefault()}><Sun size={16} aria-hidden="true"/>Light</Menu.RadioItem>
        <Menu.RadioItem value="dark" onSelect={e=>e.preventDefault()}><Moon size={16} aria-hidden="true"/>Dark</Menu.RadioItem>
      </Menu.RadioGroup>
      <Menu.Item className="s-menu-out" onSelect={onSignOut}><DoorMark/>Log out</Menu.Item>
    </Surface>
  </Menu.Root>
}

const TESTING=['testing','attempts','exams']

/** The Menu button: every page the bar has no room for, and nothing it already shows. */
export function PagesMenu({pages,teacher,onLayout,open,onOpenChange}:OpenState&{pages:Entry[]; teacher:boolean; onLayout:()=>void}) {
  return <Menu.Root open={open} onOpenChange={onOpenChange}>
    <Menu.Trigger asChild><button type="button" className="s-more"><MenuIcon size={16} aria-hidden="true"/>Menu</button></Menu.Trigger>
    <Surface>
      {teacher?<>
        <Pages title="Pages" pages={pages.filter(page=>!TESTING.includes(page.id))}/>
        <Pages title="Testing" pages={pages.filter(page=>TESTING.includes(page.id))}/>
      </>:<Pages pages={pages}/>}
      {!pages.length&&<Menu.Item className="s-menu-item" onSelect={onLayout}><span>Customize layout</span></Menu.Item>}
    </Surface>
  </Menu.Root>
}
