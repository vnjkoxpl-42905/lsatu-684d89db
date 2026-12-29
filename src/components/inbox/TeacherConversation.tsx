import { useState } from "react";
import { useInbox } from "@/hooks/useInbox";
import { ConversationView } from "@/components/inbox/ConversationView";
import { MessageComposer } from "@/components/inbox/MessageComposer";
import { startJoshuaConversation } from "@/lib/joshuaThread";

/** The student's own thread with Joshua, for a popup. Mount only one at a time: typing status is one channel per thread. */
export function TeacherConversation({ actorId }: { actorId: string }) {
  const { conversations, loading, error, refresh } = useInbox({ showLast: true });
  const [startedId, setStartedId] = useState<string | null>(null);
  const thread = conversations.find(({ id, participants }) =>
    id === startedId || participants.some((person) => person.user_id !== actorId && person.is_admin),
  );

  if (thread) {
    return <ConversationView key={JSON.stringify([actorId, thread.id])} conversation={thread} compact hideHeader studentFacing onMessageSent={refresh} />;
  }
  if (error) {
    return <div className="home-chat-status" role="alert">
      <p>{error}</p>
      <button type="button" onClick={() => void refresh()}>Try again</button>
    </div>;
  }
  if (loading) return <p className="home-chat-status" role="status">Loading conversation…</p>;
  return (
    <div className="home-chat-empty">
      <p className="home-chat-status">Send Joshua a message to start the conversation.</p>
      <MessageComposer
        conversationId={startedId}
        onResolveConversation={startJoshuaConversation}
        onConversationResolved={setStartedId}
        onSent={refresh}
        studentFacing
      />
    </div>
  );
}
