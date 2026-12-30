import { describe, expect, it, vi } from 'vitest'
import { assignmentDetail, groupSearch } from './searchGroups'

const entry=(id:string,label:string,detail?:string)=>({id,label,detail,onClick:vi.fn()})
const entries=[
  entry('home','Home'),
  entry('work:a','Flaw types review','Assigned Dec 10'),
  entry('work:b','Flaw types review','Assigned Dec 21'),
  ...Array.from({length:6},(_,i)=>entry('work:x'+i,'Drill '+i)),
  entry('note:n','Flaw notes from Friday'),
  entry('personal:p','My flaw list'),
  entry('personal:p','My flaw list'),
]

describe('groupSearch',()=>{
  it('names each kind and shows every match once someone types',()=>{
    expect(groupSearch(entries,'flaw').map(g=>[g.title,g.items.map(i=>i.id)])).toEqual([
      ['Assignments',['work:a','work:b']],['Teaching notes',['note:n']],['Personal notes',['personal:p']],
    ])
    expect(groupSearch(entries,'drill')[0].items).toHaveLength(6)
  })
  it('keeps the untouched panel short',()=>{
    expect(groupSearch(entries,'  ').find(g=>g.id==='work')!.items).toHaveLength(5)
  })
  it('matches on the detail, so two assignments with one name can be told apart',()=>{
    expect(groupSearch(entries,'flaw dec 21').flatMap(g=>g.items.map(i=>i.id))).toEqual(['work:b'])
  })
  it('returns no groups when nothing matches',()=>expect(groupSearch(entries,'zebra')).toEqual([]))
})

describe('assignmentDetail',()=>{
  const row={status:'assigned',dueAt:null,createdAt:'2026-12-10T15:00:00Z'}
  it('prefers finished, then the due date, then started, then the assigned date',()=>{
    expect(assignmentDetail({...row,status:'completed',dueAt:'2026-12-30'})).toBe('Finished')
    expect(assignmentDetail({...row,status:'in_progress',dueAt:'2026-12-30'})).toBe('Due Dec 30')
    expect(assignmentDetail({...row,status:'in_progress'})).toBe('Started')
    expect(assignmentDetail(row)).toBe('Assigned Dec 10')
    expect(assignmentDetail({...row,createdAt:'not a date'})).toBeUndefined()
  })
})
