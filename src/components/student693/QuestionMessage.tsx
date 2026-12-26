import { useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { useInbox } from '@/hooks/useInbox'
import { useUserPermissions } from '@/hooks/useUserPermissions'
import { MessageComposer } from '@/components/inbox/MessageComposer'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { roleReady } from './rollout'
import { tutorThread } from './tutorThread'

function Draft({actor, address, answer, done}: {actor:string; address:string; answer?:string; done:()=>void}) {
  const {conversations, loading, error, refresh} = useInbox()
  const [include, setInclude] = useState(false)
  const threads = conversations.filter(t => tutorThread(t, actor))
  if (loading) return <p role="status">Opening your conversation…</p>
  if (error) return <div role="alert">Your conversation could not be loaded. <Button onClick={()=>void refresh()}>Try again</Button></div>
  if (threads.length !== 1) return <p><a className="underline" href="/inbox" target="_blank" rel="noopener noreferrer">Open Messages in a new tab</a> to start or choose your conversation. Add {address} there.</p>
  const id = threads[0].id
  return <>
    {answer && !include && <Button variant="outline" onClick={()=>setInclude(true)}>Add my answer ({answer})</Button>}
    <MessageComposer key={JSON.stringify([actor,id,address])} studentFacing conversationId={id}
      draftTopic={address} contextDraft={include ? 'I chose '+answer+'.' : address}
      onSent={done}/>
  </>
}

export default function QuestionMessage({address, answer}: {address:string;answer?:string}) {
  const {user} = useAuth()
  const permissions = useUserPermissions()
  const [open, setOpen] = useState(false)
  const [sent, setSent] = useState(false)
  if (!user || !roleReady(permissions,user.id) || permissions.is_admin || !permissions.has_chat_access) return null
  return <Dialog open={open} onOpenChange={setOpen}>
    <Button variant="outline" onClick={()=>{setSent(false);setOpen(true)}}>Ask Joshua</Button>
    {sent && <p role="status">Message saved in your conversation.</p>}
    <DialogContent className="s-question-dialog max-h-[90dvh] w-[94vw] overflow-y-auto rounded-2xl sm:max-w-xl">
      <DialogTitle>Ask Joshua</DialogTitle>
      <DialogDescription>{address}. Edit your message before sending.</DialogDescription>
      {open && <Draft actor={user.id} address={address} answer={answer} done={()=>{setSent(true);setOpen(false)}}/>}
    </DialogContent>
  </Dialog>
}
