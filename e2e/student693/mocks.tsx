// Isolated sample data for the local design walk. No production client is imported.
import { sceneAccess, sceneMessages, sceneTables } from './scene'
const params = new URLSearchParams(location.search)
const fixture = params.get('fixture')
const name = fixture === 'staff' ? 'Joshua' : fixture === 'morgan' ? 'Morgan' : fixture === 'alex' ? 'Alex' : 'Josh'
const id = '00000000-0000-4000-9000-00000000693'+(name==='Alex'?'1':name==='Morgan'?'2':'0')
export const user={id,email:'student@example.invalid',user_metadata:{display_name:name},app_metadata:{student_design:name==='Alex'}}
export const useAuth=()=>({user,authReady:true,session:null,signOut:async()=>({error:null})})
export const authStub={getUser:async()=>({data:{user}}),getSession:async()=>({data:{session:{access_token:'sample'}}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}
// ?scene=full fills the thread, the calendar and two months of answers.
const scene=params.get('scene')==='full'?sceneTables(id):null
const classroom={display_name:name,test_date:null,has_seen_tour:!params.has('newstudent')}
const dbKey='sample.notes.'+id
const pages=()=>JSON.parse(localStorage.getItem(dbKey)??'[]')
// Sample RC sessions and answers live only in this preview tab.
const sampleReadingRows:Record<string,any[]> = {rc_drill_sessions:[], rc_attempts:[]}
// ?reading=open starts with one unfinished reading drill and one finished one.
if(params.get('reading')==='open')sampleReadingRows.rc_drill_sessions.push(...['in_progress','completed'].map((status,n)=>({id:'00000000-0000-4000-9000-0000000069a'+n,user_id:id,passage_ids:[12+n],status,excluded_from_analytics:false,config:{source:'manual',reveal:'after_each_passage',timing:{mode:'unlimited'}},started_at:new Date(Date.now()-(n+1)*36e5).toISOString(),completed_at:status==='completed'?new Date().toISOString():null})))
const reactions:any[]=[{message_id:'sample-1',user_id:'tutor',emoji:'👍'}]
// Past exams and sections. ?attempts= none, fail, slow, or one of the two kinds alone.
const attempts=params.get('attempts')
const ago=(days:number)=>new Date(Date.now()-days*864e5).toISOString()
const run=(n:string,pt:number,days:number,current_leg:number,right:number[]=[])=>({id:'run-'+n,user_id:id,revision:1,pt,pace:'standard',section_seconds:2100,current_leg,break_after_leg:2,break_taken:false,status:right.length?'complete':'in_progress',created_at:ago(days),updated_at:ago(days),
  legs:[25,27,26].map((questionCount,i)=>({kind:i===1?'rc':'lr',section:i+1,questionCount,...(right.length?{correct:right[i]}:{})}))})
const sampleRuns=[run('a',156,9,1),run('b',148,33,3,[21,20,22]),run('c',141,74,3,[18,17,20]),run('d',132,410,0)]
const sat=(n:number,kind:'lr'|'rc',preptest:number,section:number,days:number,answered:number,correct:number|null,done=true,training=false)=>({id:'sat-'+n,kind:kind+'-section',status:done?'completed':'in-progress',preptest,section,startedAt:ago(days),updatedAt:ago(days),answered,total:kind==='lr'?25:27,correct,href:(done?'/review/section/sat-':'/drill?resume=sat-')+n,...(training?{training}:{})})
const sampleSections=[sat(1,'lr',159,1,2,11,null,false),sat(2,'lr',158,2,4,25,22),sat(3,'rc',158,3,6,27,null),sat(4,'lr',152,2,12,25,19,true,true),sat(5,'rc',150,4,30,27,21),sat(6,'lr',149,1,31,25,20),sat(7,'lr',149,3,31,24,17),sat(8,'rc',147,2,48,6,null,false),sat(9,'lr',146,2,52,25,18),sat(10,'lr',145,4,61,25,16),sat(11,'rc',144,1,75,27,19),sat(12,'lr',143,2,390,25,14)]
export const listPracticeSectionAttempts=async()=>{ if(attempts==='slow')await new Promise(r=>setTimeout(r,1500)); if(attempts==='fail')throw new Error('Sample load failed'); return attempts==='none'?[]:attempts==='unfinished'?sampleSections.filter(x=>x.status!=='completed'):sampleSections }
const table=(tableName:string)=>{
  let row:any,op='',start=0,end=Infinity
  const filters:Record<string,unknown>={}
  const result=(single:boolean)=>{
    if(tableName==='profiles')return {data:single?classroom:[classroom],error:null}
    if(tableName==='messages'&&op==='insert'){
      if(params.has('partial'))return {data:row,error:null}
      sessionStorage.setItem('sample.attempts', String(Number(sessionStorage.getItem('sample.attempts'))+1))
      return {error:new Error('Delivery disabled in this preview'),data:null}
    }
    if(scene&&!op&&Object.hasOwn(scene,tableName))return {data:structuredClone(scene[tableName].slice(start,end+1)),error:null,count:scene[tableName].length}
    if(Object.hasOwn(sampleReadingRows,tableName)){
      const all=sampleReadingRows[tableName]
      if(op==='insert'){
        if(row.user_id!==id)return {data:null,error:new Error('Wrong owner')}
        const now=new Date().toISOString()
        all.push({status:'in_progress',started_at:now,attempted_at:now,...row})
        filters.id=row.id
      }
      // The clock writer compares its previous JSON config before updating the row.
      const rows=all.filter(x=>x.user_id===id&&Object.entries(filters).every(([key,value])=>{
        if(key!=='config')return x[key]===value
        return JSON.stringify(x.config)===(typeof value==='string'?value:JSON.stringify(value))
      }))
      if(op==='update')for(const entry of rows)Object.assign(entry,row)
      return {data:structuredClone(single?rows[0]??null:rows.slice(start,end+1)),error:null,count:rows.length}
    }
    if(tableName==='practice_test_runs')return {data:attempts==='none'?[]:sampleRuns,error:null}
    if(tableName==='message_reactions'){
      if(params.has('noreactions'))return {data:null,error:new Error('No such table')}
      if(op==='upsert'){
        if(params.has('fail'))return {data:null,error:new Error('Sample save failed')}
        const at=reactions.findIndex(x=>x.message_id===row.message_id&&x.user_id===row.user_id)
        if(at>=0)reactions[at]=row;else reactions.push(row)
      }
      return {data:structuredClone(reactions),error:null,count:reactions.length}
    }
    if(tableName!=='journal_pages')return {data:single?row??null:[],error:null,count:0}
    const all=pages()
    if(op && params.has('fail'))return {data:null,error:new Error('Sample save failed')}
    const rows=all.filter((x:any)=>x.user_id===id&&Object.keys(filters).every(k=>x[k]===filters[k]))
    if(op==='insert'){
      if(row.user_id!==id)return {data:null,error:new Error('Wrong owner')}
      all.push(row)
    }
    if(op==='update'&&rows.length===1)Object.assign(rows[0],row,{updated_at:new Date().toISOString()})
    if(op)localStorage.setItem(dbKey,JSON.stringify(all))
    return {data:op==='insert'?row:single?rows[0]??null:rows.slice(start,end+1),error:null,count:rows.length}
  }
  const q:any=new Proxy({}, {get:(_,k)=>{
    if(k==='then') return (resolve:any)=>resolve(result(false))
    if(k==='single'||k==='maybeSingle')return async()=>result(true)
    if(k==='range')return (a:number,b:number)=>{start=a;end=b;return q}
    if(k==='eq')return (field:string,v:unknown)=>{filters[field]=v;return q}
    if(k==='update')return (r:any)=>{row=r;op='update';return q}
    if(k==='upsert')return (r:any)=>{row=r;op='upsert';return q}
    if(k==='insert')return (r:any)=>{op='insert';row={is_archived:false,...r,id:r.id??crypto.randomUUID(),created_at:new Date().toISOString(),updated_at:new Date().toISOString()};return q}
    return ()=>q
  }})
  return q
}
export const supabase={storage:{from:()=>({upload:async()=>({error:new Error("Sample upload failed")})})},auth:authStub,from:table,rpc:async(name:string)=>({data:name==='read_review_episodes_v1'?{episodes:[],events:[]}:scene&&name==='get_student_work_access'?sceneAccess(scene):[],error:null}),channel:()=>table('mock'),removeChannel:()=>{},functions:{invoke:async(name:string,opts?:{method?:string,body?:{action?:string}})=>{
  if(fixture==='staff' && name==='admin-manage-users' && opts?.method==='GET')return {data:useHubStudents().rows,error:null}
  if(fixture==='staff' && name==='teacher-post-session-sync' && opts?.body?.action==='agenda')return {data:{ok:true,events:[]},error:null}
  if(name.startsWith('student-booking')&&!params.has('schedulefail')){
    const at=(days:number,hour:number)=>{const d=new Date();d.setDate(d.getDate()+days);d.setHours(hour,0,0,0);return d.toISOString()}
    if(opts?.body?.action==='slots')return {data:{pass:null,slots:scene?[1,3,4,7,8,11,14].flatMap(day=>[10,11,13,14,15,17,18,19].slice(day%3).map(hour=>({start_at:at(day,hour),end_at:at(day,hour+1)}))):[]},error:null}
    const bookings=params.has('unbooked')?[]:[2,9].map(days=>({source:'redemption',id:'sample-'+days,start_at:at(days,16),end_at:at(days,17),status:'booked',meet_url:'https://meet.example.test/sample',calendar_status:'synced',reschedule_count:0,google_event_id:null,can_reschedule:true}))
    return {data:{pass:{status:'active',total_credits:5,used_credits:2,credits_remaining:3,session_length_minutes:60,expires_at:null},bookings,offers:[]},error:null}
  }
  return {data:null,error:new Error('Disabled in local preview')}
}}}
export const useUserPermissions=()=>({loading:false,resolved:fixture!=='unresolved',resolvedFor:fixture==='stale'?'old-id':id,is_admin:fixture==="staff"||fixture==="stale",has_classroom_access:fixture!=="practice",has_drill_access:true,has_chat_access:fixture!=="restricted"&&fixture!=="practice",has_analytics_access:true,has_activity_access:true,has_schedule_access:true,has_practice_access:true,has_journal_access:fixture!=="restricted",has_flagged_access:true})
export const useReadingCenterAccess=()=>({allowed:true,isPending:false})
export const useUnreadMessageCount=()=>1
const assignment={key:'local',refId:'local',kind:'guided',status:'assigned',sourceTable:'guided_drill_assignments',title:'Recall the main point',route:'/practice/drills',subtitle:'Guided drill',isUnread:true,createdAt:new Date().toISOString(),dueAt:new Date().toISOString()}
const openRows=[assignment,{...assignment,key:'local2',refId:'local2',title:'Practice conclusion questions',status:'in_progress'}]
export const rows=fixture==='empty'?[]:fixture==='practice'?[
  {...assignment,route:'/guided/local',title:'Assigned guided exercise'},
  {...assignment,key:'hidden',sourceTable:'homework_assignments',title:'Assigned classroom exercise'}
]:name==='Josh'?openRows:[...openRows,{...assignment,key:'finished',status:'completed',title:'Reviewed section',isUnread:false}].map(r=>({...r,title:name+' '+r.title,key:id+r.key,refId:id+r.key}))
export const buildAssignedRows=()=>[]
// ?courses= one, finished, loading or fail. Anything else shows the full spread.
const courseCase=params.get('courses')
const course=(key:string,title:string,subtitle:string,route:string,changes={})=>({...assignment,key,refId:key,kind:'bootcamp',sourceTable:'bootcamps',title,subtitle,route,isUnread:false,dueAt:null,...changes})
const allCourses=[
  course('c1','Causation Station','Spot a causal claim, then test what else could explain it.','/bootcamp/causation-station',{status:'in_progress',dueAt:new Date(Date.now()+3*864e5).toISOString()}),
  course('c2','Conditional Reasoning','Read, diagram and combine conditional statements, one idea at a time.','/bootcamp/conditionals',{dueAt:new Date(Date.now()+9*864e5).toISOString()}),
  course('c3','Intro to Logical Reasoning','How an LSAT argument is built.','/bootcamp/intro-to-lr',{openedAt:ago(1)}),
  course('c4','Conditional Indicators Refresher','','/conditional-indicators-refresher'),
  course('c5','Abstract','Put a dense passage into plain words.','/topics/abstract',{status:'completed'}),
]
const courseRows=courseCase===null?[]:courseCase==='one'?allCourses.slice(1,2):courseCase==='finished'?allCourses.slice(4):allCourses
const feedRows=[...rows,...courseRows]
export const useAssignedTodoFeed=()=>({rows:courseCase==='loading'||courseCase==='fail'?[]:feedRows,loading:courseCase==='loading',failed:courseCase==='fail',retry:()=>{},evidenceWarnings:[]})
export const routeWithReturnTo=(url:string)=>url
export const usePracticeRating=()=>({profile:{bySkill:new Map(),eligibleCount:48,calibration:{count:48,expectedCorrect:30,actualCorrect:32},LR:{count:60,rating:1452},RC:{count:40,rating:1410},overall:{count:100,rating:1431}},loading:false,refresh:()=>{}})
export const useRailPrefs=()=>({prefs:{order:['home','my-work','practice','testing','review','schedule'],hidden:[],groups:{}}})
export const useOrbitalActive=()=>({active:false,setActive:noop})
function noop(){}
export const useSelectedHubStudent=()=>({student:null,loading:false})
export const useStudentEmail=()=>({data:null,isLoading:false})
export const useHubStudents=()=>({loading:false,rows:['Hana Ito','Celia Moreno','Marcus Lee','Lydia Park','Zoë Adams','Ivory Chen'].map((display_name,i)=>({
  display_name,class_id:'sample-'+i,email:'student'+i+'@example.test',role:'student',last_seen_at:new Date(Date.now()-i*3600000).toISOString()
}))})
const person=fixture==='staff'?{id:'j',user_id:'tutor',is_admin:false,display_name:'Celia Moreno'}:{id:'j',user_id:'tutor',is_admin:true,display_name:'Joshua'}
const today=new Date().toISOString()
export const thread={id:'thread',subject:null,created_at:today,last_message_at:today,last_message:{body:'Can we move Friday to 5?',created_at:today,sender_id:'tutor'},participants:[person,{id:'a',user_id:user.id,is_admin:fixture==='staff',display_name:name,...(scene?{last_read_at:new Date(new Date().setHours(8,32,0,0)).toISOString()}:{})}],unread:true}
const messages=scene?sceneMessages(user.id):['Try asking which statement the other sentences support.','I narrowed it down to two close answers.','I picked six questions where the conclusion comes first. Which one was hardest to spot?'].map((body,i)=>({id:'sample-'+i,conversation_id:'thread',body,sender_id:i===1?user.id:'tutor',attachments:[],created_at:new Date(Date.now()-(3-i)*3600000).toISOString()}))
export const useConversationMessages=()=>({messages,refresh:noop,deleteMessage:noop,loading:false})
export const useInbox=()=>({loaded:true,conversations:[thread],refresh:noop,loading:false,unreadCount:1})
export const acknowledgeConversationMessages=noop
export const useTypingIndicator=()=>({otherTyping:false,sendTyping:noop,stopTyping:noop})
export const useNotifications=()=>({notifications:[],loading:false,unreadCount:0,markAllRead:noop,markSignupNotificationsRead:noop})
export const clearConversationNotifications=noop
export const notificationsQueryKey=()=>['sample']
export const notificationsUnreadQueryKey=()=>['sample-unread']
export const loadNotifications=async()=>[]
export const loadNotificationsUnreadCount=async()=>0
