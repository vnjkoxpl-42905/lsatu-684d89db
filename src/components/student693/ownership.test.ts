import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPage, listPages, updateMyNotePage } from '@/lib/journalService'
import { tutorThread } from './tutorThread'
import type { Participant } from '@/hooks/useInbox'

const db = vi.hoisted(()=>({ from:vi.fn(), getUser:vi.fn() }))
vi.mock('@/integrations/supabase/client',()=>({supabase:{from:db.from,auth:{getUser:db.getUser}}}))
vi.mock('@/lib/wajService',()=>({}))
vi.mock('@/lib/wajNotesService',()=>({}))

function query(){
  const chain = {
    eq:vi.fn().mockReturnThis(), order:vi.fn().mockReturnThis(),
    select:vi.fn().mockReturnThis(), insert:vi.fn().mockReturnThis(),
    update:vi.fn().mockReturnThis(), range:vi.fn(), single:vi.fn(), maybeSingle:vi.fn()
  }
  db.from.mockReturnValue(chain)
  return chain
}

describe('Existing student records',()=>{
  beforeEach(()=>{
    vi.clearAllMocks()
    db.getUser.mockResolvedValue({data:{user:{id:'alex'}}})
  })
  it('loads all 1,205 notes in stable order and scopes every page to the signed-in student',async()=>{
    const rows=Array.from({length:1205},(_,index)=>({id:String(index),user_id:'alex'}))
    const chain=query()
    chain.range.mockImplementation((first:number,last:number)=>({data:rows.slice(first,last+1)}))
    expect((await listPages()).map(page=>page.id)).toEqual(rows.map(row=>row.id))
    expect(chain.range.mock.calls).toEqual([[0,499],[500,999],[1000,1499]])
    expect(chain.eq.mock.calls).toEqual(Array(3).fill([['user_id','alex'],['is_archived',false]]).flat())
    expect(chain.order.mock.calls.map(call=>call[0])).toEqual(Array(3).fill(['sort_order','id']).flat())
  })
  it('does not return a partial notebook if the next request fails', async()=>{
    const chain=query()
    chain.range.mockResolvedValueOnce({data:Array.from({length:500},(_,id)=>({user_id:'alex',id}))})
      .mockResolvedValueOnce({error:new Error('Offline')})
    await expect(listPages()).rejects.toThrow('Offline')
  })
  it('rejects another owner on read and before inserting a draft',async()=>{
    query().range.mockResolvedValue({data:[{id:'1',user_id:'morgan'}]})
    await expect(listPages()).rejects.toThrow(/account changed/)
    db.from.mockClear()
    await expect(createPage({expectedOwnerId:'morgan'})).rejects.toThrow(/account changed/)
    expect(db.from).not.toHaveBeenCalled()
  })
  it('requires a confirmed id and owner after insertion',async()=>{
    query().single.mockResolvedValue({data:{id:'1',user_id:'morgan'}})
    await expect(createPage({expectedOwnerId:'alex'})).rejects.toThrow(/verify/)
  })
  it('never retries stale or archived edits as an unconditional update',async()=>{
    const chain=query()
    chain.maybeSingle.mockResolvedValue({data:null})
    await expect(updateMyNotePage('abc','Title',{type:'doc'},'v1')).rejects.toThrow(/changed/)
    expect(chain.update).toHaveBeenCalledTimes(1)
    expect(chain.eq.mock.calls).toEqual([['id','abc'],['user_id','alex'],['type','doc'],['is_archived',false],['updated_at','v1']])
  })
  it('only prepares a question in a private thread with the signed-in student and a tutor',()=>{
    const student={user_id:'alex'}, tutor={user_id:'j',is_admin:true}, stranger={user_id:'morgan'}
    const valid=(...participants:Partial<Participant>[])=>tutorThread({participants:participants as Participant[]},'alex')
    expect(valid(student,tutor)).toBe(true)
    expect(valid(student,tutor,stranger)).toBe(false)
    expect(valid(student,stranger)).toBe(false)
    expect(valid(tutor,stranger)).toBe(false)
  })
})
