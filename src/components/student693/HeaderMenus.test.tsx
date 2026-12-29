import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { StudentHeader, type Entry } from './StudentHeader'

vi.mock('@/components/questionfinder/QuestionFinder',()=>({default:()=>null}))
vi.mock('./StudentTools',()=>({StudentTools:()=>null}))
vi.mock('@/lib/journalService',()=>({listPages:async()=>[]}))

const go=vi.fn(), onTheme=vi.fn(), onSignOut=vi.fn(), opened=vi.fn()
const items=(pairs:[string,string][]):Entry[]=>pairs.map(([id,label])=>({id,label,onClick:()=>opened(id)}))
const STUDENT=items([['home','Home'],['my-work','My Work'],['practice','Practice'],['testing','Testing Centre'],['review','Review'],['library','Library'],['schedule','Schedule'],['analytics','Analytics']])
const TEACHER=items([['workspace','Teacher Workspace'],['students','Students'],['whiteboard','Whiteboard'],['home','Home'],['practice','Practice'],['testing','Testing Centre'],['review','Review'],['library','Library'],['attempts','Attempts'],['exams','All Exams']])

let sheet:HTMLStyleElement
/** Stands in for the stylesheet: what the bar drops at this window width. */
function hide(...ids:string[]){ sheet.textContent=ids.map(id=>`nav ${id==='more'?'.s-more':`[data-id="${id}"]`}{display:none}`).join('') }
function show(list=STUDENT,teacher=false,dark=false,classroom=false){
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter>
    <StudentHeader items={list} teacher={teacher} index={[]} actorId="a" notesAllowed={classroom} name="Josh" email="josh@example.test" reading chat unread={0} bell={null} drill={false} dark={dark} go={go} onTheme={onTheme} onSignOut={onSignOut}/>
  </MemoryRouter></QueryClientProvider>)
}
const open=(name:string)=>{ fireEvent.keyDown(screen.getByRole('button',{name}),{key:'Enter'}); return screen.findByRole('menu') }
const openProfile=()=>open('Account menu'), openPages=()=>open('Menu')
const bar=()=>within(screen.getByRole('navigation')).getAllByRole('button').map(link=>link.textContent)
const rows=(menu:HTMLElement)=>[...menu.querySelectorAll('[role^=menuitem]')].map(row=>row.textContent)

describe('header menus',()=>{
  beforeEach(()=>{ vi.clearAllMocks(); sheet=document.head.appendChild(document.createElement('style')) })
  afterEach(()=>sheet.remove())

  it('keeps the avatar to the account, on every screen',async()=>{
    show()
    const menu=await openProfile()
    expect(rows(menu)).toEqual(['Account','Customize layout','Light','Dark','Log out'])
    expect(menu).toHaveTextContent('Joshjosh@example.test')
  })
  it('offers the tour again to a classroom student, and never to a teacher',async()=>{
    show(STUDENT,false,false,true)
    const menu=await openProfile()
    expect(rows(menu)).toEqual(['Account','Customize layout','Take the tour','Light','Dark','Log out'])
    fireEvent.click(within(menu).getByRole('menuitem',{name:'Take the tour'}))
    expect(go).toHaveBeenCalledWith('/classroom?tour=1')
    cleanup()
    show(TEACHER,true,false,true)
    expect(rows(await openProfile())).not.toContain('Take the tour')
  })
  it('looks the same for a teacher and does not cover the page with its own tip after closing',async()=>{
    show(TEACHER,true)
    const avatar=screen.getByRole('button',{name:'Account menu'})
    expect(avatar.querySelector('svg')).toBeInTheDocument()
    expect(avatar).toHaveTextContent('')
    const menu=await openProfile()
    fireEvent.keyDown(menu,{key:'Escape'})
    await waitFor(()=>expect(screen.queryByRole('menu')).toBeNull())
    await waitFor(()=>expect(avatar).toHaveFocus())
    expect(screen.queryByRole('tooltip')).toBeNull()
    fireEvent.blur(avatar)
    fireEvent.focus(avatar)
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Your account')
  })
  it('links a student to every page once, without repeating what Practice and Analytics already open',()=>{
    hide('more'); show()
    expect(bar()).toEqual(['Home','My Work','Reading Center','Practice','Analytics','Library','Schedule'])
  })
  it('links Testing Centre and Review directly when nothing else opens them',()=>{
    hide('more'); show(STUDENT.filter(x=>x.id!=='practice'&&x.id!=='analytics'))
    expect(bar()).toEqual(['Home','My Work','Reading Center','Testing Centre','Review','Library','Schedule'])
  })
  it('marks Practice while a full test is open',()=>{
    show(STUDENT.map(x=>x.id==='testing'?{...x,active:true}:x))
    expect(screen.getByRole('button',{name:'Practice'})).toHaveAttribute('aria-current','page')
  })
  it('puts the links a narrow bar drops in Menu',async()=>{
    hide('schedule','library','analytics'); show()
    expect(rows(await openPages())).toEqual(['Library','Schedule','Analytics'])
  })
  it('groups a teacher\'s other pages and keeps the avatar personal',async()=>{
    show(TEACHER,true)
    const menu=await openPages()
    expect(within(screen.getByRole('group',{name:'Pages'})).getAllByRole('menuitem').map(x=>x.textContent)).toEqual(['Reading Center','Review','Library'])
    expect(within(screen.getByRole('group',{name:'Testing'})).getAllByRole('menuitem').map(x=>x.textContent)).toEqual(['Testing Centre','Attempts','All Exams'])
    expect(rows(menu)).toHaveLength(6)
  })
  it('closes Menu when a wider window takes its button away',async()=>{
    show(); await openPages(); hide('more')
    fireEvent(window,new Event('resize'))
    await waitFor(()=>expect(screen.queryByRole('menu')).toBeNull())
  })
  it('opens the account, the layout, a page and logs out',async()=>{
    hide('library'); show()
    await openProfile(); fireEvent.click(screen.getByRole('menuitem',{name:'Account'}))
    expect(go).toHaveBeenLastCalledWith('/classroom/account')
    await openProfile(); fireEvent.click(screen.getByRole('menuitem',{name:'Customize layout'}))
    expect(go).toHaveBeenLastCalledWith('/classroom/account?section=layout')
    await openPages(); fireEvent.click(screen.getByRole('menuitem',{name:'Library'}))
    expect(opened).toHaveBeenCalledWith('library')
    await openProfile(); fireEvent.click(screen.getByRole('menuitem',{name:'Log out'}))
    expect(onSignOut).toHaveBeenCalledOnce()
  })
  it('switches the theme only when the other one is picked, and stays open',async()=>{
    show(); await openProfile()
    expect(screen.getByRole('menuitemradio',{name:'Light'})).toHaveAttribute('aria-checked','true')
    fireEvent.click(screen.getByRole('menuitemradio',{name:'Light'})); expect(onTheme).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('menuitemradio',{name:'Dark'})); expect(onTheme).toHaveBeenCalledOnce()
    expect(screen.getByRole('menu')).toBeInTheDocument()
  })
  it('leads back to Customize layout when every other page is hidden',async()=>{
    show(items([['home','Home'],['practice','Practice']])); await openPages()
    fireEvent.click(screen.getByRole('menuitem',{name:'Customize layout'}))
    expect(go).toHaveBeenCalledWith('/classroom/account?section=layout')
  })
})
