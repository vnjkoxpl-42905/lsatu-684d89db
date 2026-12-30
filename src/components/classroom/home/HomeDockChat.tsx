import inscription from "@/components/student693/assets/inscription.svg";
import type { ReactNode } from "react";
import * as Popover from "@radix-ui/react-popover";
import { MessageCircle, X } from "lucide-react";
import { TeacherConversation } from "@/components/inbox/TeacherConversation";

export function HomeDockChat({ actorId, unread, onOpen, preview }: {
  actorId?: string | null;
  unread: number;
  onOpen: (route: string) => void;
  preview?: ReactNode;
}) {
  return (
    <Popover.Root>
      <Popover.Trigger title="Messages" aria-label={`Messages, ${unread} unread`}>
        <MessageCircle size={18} aria-hidden="true" />
        <span>Messages</span>
      </Popover.Trigger>
      <Popover.Content align="end" side="top" sideOffset={12} collisionPadding={12}
        className="home-dock-chat" aria-label="Chat with Joshua">
        <header className="home-chat-header">
          <span className="home-chat-avatar" aria-hidden="true"><img width="25" height="25" src={inscription} alt="" /></span>
          <h2>Joshua</h2>
          <Popover.Close asChild>
            <button type="button" className="home-chat-inbox" onClick={() => onOpen("/inbox")}>Open inbox</button>
          </Popover.Close>
          <Popover.Close aria-label="Close chat"><X size={17} aria-hidden="true" /></Popover.Close>
        </header>
        <div className="home-chat-body">
          {preview ?? (actorId
            ? <TeacherConversation actorId={actorId} />
            : <p className="home-chat-status">Sign in to message Joshua.</p>)}
        </div>
      </Popover.Content>
    </Popover.Root>
  );
}
