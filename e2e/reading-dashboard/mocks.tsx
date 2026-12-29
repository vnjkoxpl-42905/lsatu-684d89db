// Invented sample work for the local design walk. ?state= full (default), sparse, empty, loading, error.
import {buildEntries} from '@/features/reading-center/rc-recall/lib/history'
const state=new URLSearchParams(location.search).get('state')??'full'
const user={id:'sample-student',email:'student@example.invalid',user_metadata:{}}
export const useAuth=()=>({user,authReady:true,session:null})
export const useUserPermissions=()=>({is_admin:false,loading:false,resolved:true})
export const useReadingCenterAccess=()=>({allowed:true,isPending:false,isError:false})
export const useClassroomDestinationAcknowledgment=()=>{}
export const supabase={from(){throw new Error('No database in this preview')}}
export const useTags=()=>({data:[]})
export const usePreferences=()=>({data:{theme:new URLSearchParams(location.search).get('theme')??'light'}})
const mutation=()=>({mutate(){},mutateAsync:async()=>{}})
export const useSaveTag=mutation,useDeleteTag=mutation,useUpsertPassage=mutation
const ago=(days:number)=>new Date(Date.now()-days*864e5).toISOString()
const query=<T,>(data:T)=>({data:state==='loading'||state==='error'?undefined:data,isLoading:state==='loading',isPending:state==='loading',isError:state==='error',error:state==='error'?new Error('offline'):null,refetch:async()=>{}})
const none=state==='empty'
const lr=none||state==='sparse'?[]:[['a','PT149.S1',1,'in_progress'],['b','PT148.S3',3,'completed'],['c','PT147.S1',8,'completed'],['d','PT145.S2',12,'completed'],['e','PT144.S4',19,'completed'],['f','PT143.S1',26,'completed']]
const assignments=lr.map(([id,title,days,status])=>({id,student_id:user.id,title,mode:'section',source_section:title,status,created_at:ago(+days),started_at:ago(+days),completed_at:status==='completed'?ago(+days):null}))
const grades=lr.filter(r=>r[3]==='completed').map(([id,title,days],i)=>({assignment_id:id,attempt_no:1,source_section:title,graded_at:ago(+days),section:{mean_coverage:[.81,.74,.77,.62,.55][i],total_seconds:1300+i*190}}))
const titles=['The Lighthouse Keepers','Why Rivers Change Course','A Short History of Salt','Bees and the Shape of Cities','The Weight of Glass and Other Notes on Medieval Workshops']
const passages=none?[]:titles.map((title,i)=>({id:'p'+i,slug:'p'+i,title}))
const progress=none?[]:titles.slice(0,state==='sparse'?2:5).map((_,i)=>({passage_id:'p'+i,word_index:400,completed_at:i===1&&state!=='sparse'?null:ago(i*3+.4),last_opened_at:ago(i*3+.4),hidden_from_recent:false}))
const pace=[900,180,183,182,186,180,168,214,176]
const sessions=none?[]:pace.map((wpm,i)=>({id:'s'+i,passage_id:'p'+(8-i)%5,reading_mode:'rsvp',wpm,words_read:640,active_ms:640/wpm*60000,paused_ms:0,started_at:ago((9-i)*1.5),ended_at:ago((9-i)*1.5)}))
export const useRecallDashboard=()=>query({assignments,grades})
export const useDashboardSessions=()=>query(sessions)
export const useDashboardPassages=()=>query(passages)
export const useSessions=useDashboardSessions,usePassages=useDashboardPassages,useSavePreferences=mutation
export const useReadingProfile=()=>query('Sample student')
export const useDashboardProgress=()=>query(progress)
export const useReadingProfile=()=>query('Ada Sample')
const attempts=none?[]:[[140,4,2,372,1],[139,2,4,512,1],[138,3,5,95,0],[136,1,9,430,1],[135,4,11,610,1],[134,2,14,388,1],[133,1,17,120,0],[132,3,20,450,1]].map(([preptest,section,days,elapsed,done],i)=>({id:'r'+i,student_id:user.id,mode:'rc_recall',preptest,section,passage_ids:[1,2,3,4].slice(0,i%3===1?1:4),confirmation_scope:null,started_at:ago(days),finished_at:ago(days-.02),elapsed_seconds:elapsed,completed:!!done})) as never[]
const entries=state==='loading'||state==='error'?[]:buildEntries(attempts,[],[])
export const useRcHistory=()=>({...query({pages:[{attempts,recaps:[]}]}),entries,hasNextPage:false,isFetchingNextPage:false,fetchNextPage(){},refreshLocal(){}})
