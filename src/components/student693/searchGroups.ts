import type { Entry } from './StudentHeader'

export type SearchGroup = { id:string; title:string; items:Entry[] }

const KINDS=[
  { id:'work', title:'Assignments', resting:5 },
  { id:'page', title:'Pages', resting:Infinity },
  { id:'note', title:'Teaching notes', resting:3 },
  { id:'personal', title:'Personal notes', resting:3 },
]

function kindOf(entry:Entry){
  const prefix=entry.id.slice(0,entry.id.indexOf(':'))
  return KINDS.some(kind=>kind.id===prefix)?prefix:'page'
}

/**
 * One list per kind of thing, so a page never sits unlabelled between two
 * assignments. Before anyone types, the long kinds show only their first few;
 * a typed search shows every match. Every word must match the name, detail or searchable note text.
 */
export function groupSearch(entries:Entry[], query:string):SearchGroup[]{
  const words=query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const seen=new Set<string>()
  const matches=entries.filter(entry=>{
    const text=entry.searchText ?? (entry.label+' '+(entry.detail??'')).toLowerCase()
    if(seen.has(entry.id)||!words.every(word=>text.includes(word)))return false
    seen.add(entry.id)
    return true
  })
  return KINDS.map(({id,title,resting})=>{
    const items=matches.filter(entry=>kindOf(entry)===id)
    return { id, title, items:words.length?items:items.slice(0,resting) }
  }).filter(group=>group.items.length>0)
}

/** "Due Jan 4", "Assigned Dec 12", "Finished": enough to tell twins apart. */
export function assignmentDetail(row:{ status:string; dueAt:string|null; createdAt:string }):string|undefined{
  const day=(raw:string)=>{
    // A bare date is a calendar day. Read as UTC it lands a day early here.
    const date=new Date(/^\d{4}-\d{2}-\d{2}$/.test(raw)?raw+'T12:00:00':raw)
    return Number.isNaN(date.getTime())?null:date.toLocaleDateString('en-US',{month:'short',day:'numeric'})
  }
  if(row.status==='completed')return 'Finished'
  const due=row.dueAt?day(row.dueAt):null
  if(due)return 'Due '+due
  if(row.status==='in_progress')return 'Started'
  const assigned=day(row.createdAt)
  return assigned?'Assigned '+assigned:undefined
}
