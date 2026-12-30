import type { Conversation } from '@/hooks/useInbox'

export function tutorThread(thread: Pick<Conversation,'participants'> | undefined | null, actor?: string) {
  if (!thread || !actor || thread.participants.length !== 2) return false
  return thread.participants.some(p => p.user_id === actor) &&
    thread.participants.some(p => p.user_id && p.user_id !== actor && p.is_admin === true)
}
