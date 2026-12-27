import { forwardRef, useImperativeHandle } from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { StudentHeader, type Entry } from './StudentHeader'

const finder=vi.hoisted(()=>vi.fn())
vi.mock('@/components/questionfinder/QuestionFinder',()=>({
  default:forwardRef((_:object,ref)=>{useImperativeHandle(ref,()=>({open:finder}));return null}),
}))
vi.mock('./StudentTools',()=>({StudentTools:()=>null}))
vi.mock('@/lib/journalService',()=>({listPages:async()=>['student','other'].map(user_id=>({
  id:user_id,user_id,title:'Memo '+user_id,type:'doc',properties:{origin:'my_work_note',source:'/schedule'},
  body:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Conditional clue'}]}]}
}))}))

const go=vi.fn(), first=vi.fn(), second=vi.fn()
const entry=(id:string,label:string,onClick=vi.fn(),detail?:string):Entry=>({id,label,onClick,detail})
function show(drill=true,notesAllowed=false){
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter>
    <StudentHeader items={[entry('schedule','Schedule')]} index={[entry('work:a','Flaw types review',first,'Assigned Dec 10'),entry('work:b','Flaw types review',second,'Due Jan 4')]}
      actorId="student" notesAllowed={notesAllowed} name="Student" reading chat={false} unread={0} bell={null} drill={drill} dark={false} go={go} onTheme={vi.fn()} onSignOut={vi.fn()} />
  </MemoryRouter></QueryClientProvider>)
  fireEvent.click(screen.getByRole('button',{name:'Search LSAT U'}))
  return screen.getByRole('searchbox')
}

describe('header search',()=>{
  beforeEach(()=>{vi.clearAllMocks()
    HTMLDialogElement.prototype.showModal=function(){this.open=true}
    HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'))}
  })
  it('finds personal notes by body and source only for the current student',async()=>{
    const field=show(true,true)
    fireEvent.change(field,{target:{value:'schedule clue'}})
    const hit=await screen.findByRole('button',{name:/Memo student/})
    expect(screen.queryByText('Memo other')).toBeNull()
    fireEvent.click(hit)
    expect(go).toHaveBeenCalledWith('/my-work/notes?view=mine&note=student')
  })
  it('groups matches by kind and tells two assignments with one name apart',()=>{
    fireEvent.change(show(),{target:{value:'flaw'}})
    const group=screen.getByRole('group',{name:'Assignments'})
    expect(within(group).getAllByRole('button').map(b=>b.textContent?.trim())).toEqual(['Flaw types reviewAssigned Dec 10','Flaw types reviewDue Jan 4'])
    expect(screen.queryByRole('group',{name:'Pages'})).toBeNull()
  })
  it('opens the first match on Enter and walks the list with arrows',()=>{
    const field=show();field.focus();fireEvent.change(field,{target:{value:'flaw'}})
    fireEvent.keyDown(field,{key:'ArrowDown'});fireEvent.keyDown(document.activeElement!,{key:'ArrowDown'})
    expect(document.activeElement).toHaveTextContent('Due Jan 4')
    fireEvent.keyDown(document.activeElement!,{key:'ArrowUp'});fireEvent.keyDown(document.activeElement!,{key:'ArrowUp'})
    expect(document.activeElement).toBe(field)
    fireEvent.keyDown(field,{key:'Enter'})
    expect(first).toHaveBeenCalledOnce();expect(second).not.toHaveBeenCalled()
  })
  it('hands the typed words to the question finder',()=>{
    fireEvent.change(show(),{target:{value:' stretcher frame '}})
    expect(screen.getByText('No matching pages, assignments or notes.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:'Search PrepTest questions for “stretcher frame”'}))
    expect(finder).toHaveBeenCalledWith({query:'stretcher frame'})
  })
  it('offers no question search without drill access',()=>{
    show(false);expect(screen.queryByRole('button',{name:/PrepTest question/})).toBeNull()
  })
})
