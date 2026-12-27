import type { ReactElement } from 'react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { ClassroomHomeView } from '@/components/classroom/home/ClassroomHomeView'
import { buildWeek, weekDates, type ClassroomHomeModel, type HomeRow } from '@/components/classroom/home/homeModel'
import { StudentDesign } from './StudentDesign'

vi.mock('./Meridian',()=>({Meridian:()=>null}))
vi.mock('@/components/classroom/home/StudentHomePrototype',async importOriginal=>({
  ...await importOriginal<typeof import('@/components/classroom/home/StudentHomePrototype')>(),
  SavedExamScore:()=>null, StudentEclipse:()=>null,
}))
vi.mock('@/hooks/usePracticeRating',()=>({usePracticeRating:()=>({profile:null,loading:true,error:null,refresh:()=>{},partial:false})}))
vi.mock('@/components/questionfinder/useQuestionFinderBanks',()=>({
  useQuestionFinderBanks:()=>({lr:[],rcPassages:[],rcQuestions:[],loading:false,error:null,lrFailed:false,rcFailed:false}),
}))

const row = (key:string,title:string,meta:string):HomeRow=>({
  key,title,meta,kind:'activity',tone:'activity',route:'/activities/'+key,actionLabel:'Open',
  emphasis:false,isNew:false,dueToday:false,overdue:false,
})
const first=row('a','Negation Station','Activity · assigned Dec 11')
// The same assignment given twice: only the second line tells the two apart.
const repeat=row('b','Negation Station','Activity · assigned Dec 4')
const flaw=row('c','Flaw drill','Activity · assigned Dec 2')
const day=new Date(2026,11,11)
const model:ClassroomHomeModel={
  greeting:'Good morning',displayName:'Ada',isAdmin:false,
  access:{messages:true,schedule:true,activities:true,drill:true},
  dateline:'Friday, December 11, 2026',subtitle:'',daysToTest:null,dueTodayCount:0,
  hero:null,continueRow:first,rows:[first,repeat,flaw],newCount:0,message:null,messages:[],unreadMessages:0,
  homeBooking:{state:'none'},week:buildWeek(weekDates(day),[],day),weekLabel:'December 11 to 17',
}
const show=(ui:ReactElement)=>render(<StudentDesign.Provider value={true}>{ui}</StudentDesign.Provider>,{wrapper:MemoryRouter})
const trigger=()=>screen.getByRole('button',{name:'Change featured work'})
const open=()=>{ trigger().focus(); fireEvent.keyDown(trigger(),{key:'Enter'}); return screen.getByRole('menu') }

describe('Student Home',()=>{
  it('leaves quick actions to the toolbar instead of adding a second bar',()=>{
    show(<ClassroomHomeView model={model} loading={false} onOpen={vi.fn()}/>)
    expect(screen.getByRole('button',{name:'Change featured work'})).toBeInTheDocument()
    expect(screen.queryByRole('navigation',{name:'Home dock'})).toBeNull()
    expect(screen.queryByRole('button',{name:'Practice'})).toBeNull()
  })
  it('names a drill in Up next without counting its questions',()=>{
    const drill={...row('drill','First Sentence Conclusions','Guided drill · 6 questions · 30 min · assigned May 22'),kind:'guided' as const}
    const set={...row('set','PT150.S2 (LR)','Homework · 25 questions · assigned Nov 27'),kind:'homework' as const}
    show(<ClassroomHomeView model={{...model,rows:[first,drill,set]}} loading={false} onOpen={vi.fn()}/>)
    expect(screen.getByRole('button',{name:/First Sentence Conclusions/})).toHaveTextContent('Guided drillFirst Sentence Conclusions30 min · assigned May 22')
    expect(screen.getByRole('button',{name:/PT150\.S2/})).toHaveTextContent('25 questions')
  })
  it('labels the two planet buttons LR and RC and still says what they start',()=>{
    show(<ClassroomHomeView model={model} loading={false} onOpen={vi.fn()}/>)
    expect(screen.getByRole('button',{name:'Start LR Smart Drill'})).toHaveTextContent(/^LR$/)
    expect(screen.getByRole('button',{name:'Start RC Smart Drill'})).toHaveTextContent(/^RC$/)
  })
})

describe('Change featured work',()=>{
  it('lists every choice with its details and marks the one on the card',()=>{
    const {container}=show(<ClassroomHomeView model={model} loading={false} onOpen={vi.fn()}/>)
    expect(container.querySelector('.classroom-home-feature select')).toBeNull()
    const options=within(open()).getAllByRole('menuitemradio')
    expect(options.map(option=>option.textContent)).toEqual([
      'Negation StationActivity · assigned Dec 11','Negation StationActivity · assigned Dec 4','Flaw drillActivity · assigned Dec 2'])
    expect(options.map(option=>option.getAttribute('aria-checked'))).toEqual(['true','false','false'])
  })
  it('swaps the card by exact assignment, returns focus and opens nothing until asked',async()=>{
    const onOpen=vi.fn()
    show(<ClassroomHomeView model={model} loading={false} onOpen={onOpen}/>)
    fireEvent.click(within(open()).getByRole('menuitemradio',{name:/Dec 4/}))
    await waitFor(()=>expect(screen.queryByRole('menu')).toBeNull())
    expect(screen.getByRole('region',{name:'Next assignment'})).toHaveTextContent('assigned Dec 4')
    await waitFor(()=>expect(trigger()).toHaveFocus())
    expect(onOpen).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button',{name:/assigned work$/}))
    expect(onOpen).toHaveBeenCalledWith('/activities/b')
  })
  it('leads a drill with its name: kind above it, no question count',()=>{
    const drill={...row('g','Recall the main point','Guided drill · 6 questions · due today'),kind:'guided' as const,dueToday:true}
    show(<ClassroomHomeView model={{...model,continueRow:drill,rows:[drill]}} loading={false} onOpen={vi.fn()}/>)
    const card=screen.getByRole('region',{name:'Next assignment'})
    expect(within(card).getByRole('heading',{name:'Recall the main point'})).toBeInTheDocument()
    expect(card).toHaveTextContent('Guided drill')
    expect(card).toHaveTextContent('Due today')
    expect(card).not.toHaveTextContent(/6 questions/)
  })
  it('leaves the card alone on Escape',async()=>{
    show(<ClassroomHomeView model={model} loading={false} onOpen={vi.fn()}/>)
    fireEvent.keyDown(open(),{key:'Escape'})
    await waitFor(()=>expect(screen.queryByRole('menu')).toBeNull())
    expect(screen.getByRole('region',{name:'Next assignment'})).toHaveTextContent('assigned Dec 11')
  })
  it('drops one student\'s choice when another student signs in',()=>{
    const view=(id:string)=><StudentDesign.Provider value={true}><ClassroomHomeView model={model} actorId={id} loading={false} onOpen={vi.fn()}/></StudentDesign.Provider>
    const {rerender}=render(view('ada'),{wrapper:MemoryRouter})
    fireEvent.click(within(open()).getByRole('menuitemradio',{name:/Flaw drill/}))
    expect(screen.getByRole('region',{name:'Next assignment'})).toHaveTextContent('Flaw drill')
    rerender(view('ben'))
    expect(screen.getByRole('region',{name:'Next assignment'})).toHaveTextContent('assigned Dec 11')
  })
  it('is hidden when there is nothing to change to',()=>{
    show(<ClassroomHomeView model={{...model,rows:[first]}} loading={false} onOpen={vi.fn()}/>)
    expect(screen.queryByRole('button',{name:'Change featured work'})).toBeNull()
  })
})
