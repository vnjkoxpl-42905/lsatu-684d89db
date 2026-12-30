import { lazy } from 'react'
import { useLocation } from 'react-router-dom'
import { personalNotesPath } from '@/components/my-work/personalNotes'
import { NotesPanel } from './NotesPanel'
import { Toolbar, type Tool } from './Toolbar'
import { useQuickNote } from './useQuickNote'
import { TeacherConversation } from '@/components/inbox/TeacherConversation'
import { useThreadReady } from '@/hooks/useInbox'

const SchedulePanel = lazy(() => import('./SchedulePanel').then(m => ({ default: m.SchedulePanel })))

/** Quick actions that stay with the student on every page. */
export function StudentTools({actorId,go,chat,schedule,unread=0}:{actorId:string;schedule:boolean;go:(path:string)=>void;chat:boolean;unread?:number}){
  // The inbox page already shows this conversation. Two copies would share one typing channel.
  const messages=!useLocation().pathname.startsWith('/inbox')&&chat
  useThreadReady(messages?actorId:null)
  const note=useQuickNote(actorId)
  const waiting = messages ? unread : 0
  const tools:Tool[] = [{
    id:'notes', icon:'notes', title:'Notes', tip:'Write one without leaving this page', page:{label:'All notes',path:personalNotesPath},
    label:note.text?'Notes, unsaved note':undefined, dot:!!note.text, focuses:true,
    panel:leave=><NotesPanel actorId={actorId} note={note} go={leave}/>,
  }]
  if(messages) tools.push({
    id:'messages', icon:'messages', title:'Messages', tip:'Talk to Joshua from here', page:{label:'Full inbox',path:'/inbox'},
    label:unread?'Messages, '+unread+' unread':undefined, count:unread,
    panel:()=><div className="s-tool-chat"><TeacherConversation actorId={actorId}/></div>,
  })
  if(schedule) tools.push({
    id:'schedule', icon:'schedule', title:'Schedule', tip:'Sessions and due dates', page:{label:'Full schedule',path:'/schedule'},
    panel:leave=><SchedulePanel go={leave}/>,
  })
  const lead = waiting ? {id:'messages',word:(waiting>9?'9+':waiting)+(waiting===1?' new message':' new messages')}
    : {id:'notes',word:note.text?'Unsaved note':'Write a note'}
  return <Toolbar actorId={actorId} tools={tools} lead={lead} go={go} onOpen={note.forgetSaved}/>
}
