import type { ReactNode } from 'react'
import * as Menu from '@radix-ui/react-dropdown-menu'
import { ArrowUpRight, LogOut, Menu as MenuIcon, Moon, Settings, Sun, UserRound } from 'lucide-react'
import type { Entry } from './StudentHeader'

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

function Surface({children}:{children:ReactNode}) {
  return <Menu.Portal>
    <Menu.Content className="s-menu" align="end" sideOffset={8} collisionPadding={10} loop>{children}</Menu.Content>
  </Menu.Portal>
}

/** The avatar: who is signed in, and what belongs to their account. Pages never go here. */
export function ProfileMenu({name,email,dark,onTheme,onAccount,onLayout,onSignOut,open,onOpenChange,children}:OpenState&{
  name:string; email?:string; dark:boolean; onTheme:()=>void; onAccount:()=>void; onLayout:()=>void; onSignOut:()=>void; children:ReactNode
}) {
  return <Menu.Root open={open} onOpenChange={onOpenChange}>
    <Menu.Trigger asChild>{children}</Menu.Trigger>
    <Surface>
      <div className="s-menu-you"><strong>{name}</strong>{email&&<small title={email}>{email}</small>}</div>
      <Menu.Separator className="s-menu-rule"/>
      <Menu.Item className="s-menu-item" onSelect={onAccount}><UserRound size={18} aria-hidden="true"/><span>Account</span></Menu.Item>
      <Menu.Item className="s-menu-item" onSelect={onLayout}><Settings size={18} aria-hidden="true"/><span>Customize layout</span></Menu.Item>
      <Menu.RadioGroup className="s-menu-theme" aria-label="Appearance" value={dark?'dark':'light'} onValueChange={next=>{ if((next==='dark')!==dark)onTheme() }}>
        <Menu.RadioItem value="light" onSelect={e=>e.preventDefault()}><Sun size={16} aria-hidden="true"/>Light</Menu.RadioItem>
        <Menu.RadioItem value="dark" onSelect={e=>e.preventDefault()}><Moon size={16} aria-hidden="true"/>Dark</Menu.RadioItem>
      </Menu.RadioGroup>
      <Menu.Separator className="s-menu-rule"/>
      <Menu.Item className="s-menu-item s-menu-quiet" onSelect={onSignOut}><LogOut size={18} aria-hidden="true"/><span>Log out</span></Menu.Item>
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
