import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { markCardRead, markCompleted, markStarted } from '@/lib/guidedDrills';
import { createInteractiveLifecycle } from '@/lib/interactiveGuidedDrill';
import {
  createWorkbookSaver,
  loadWorkbook,
  parseWorkbookMessage,
  workbookMilestone,
} from '@/lib/workbookProgress';

interface Props {
  src: string;
  title: string;
  assignmentId?: string | null;
  assignmentStatus?: string | null;
  /** Set for a workbook that keeps the student's writing on their account (2026-12-05). */
  workbook?: string | null;
  onReturn: () => void;
}

/**
 * Hosts a self-contained interactive guided drill. The HTML is the whole drill;
 * the parent records assignment lifecycle from its postMessage events. A workbook
 * also has its writing loaded from and saved to the student's account here.
 */
export function InteractiveGuidedDrillFrame({ src, title, assignmentId, assignmentStatus, workbook, onReturn }: Props) {
  const iframeRef = React.useRef<HTMLIFrameElement>(null);
  const { user } = useAuth();
  const userId = user?.id ?? null;

  React.useEffect(() => {
    const handle = createInteractiveLifecycle({
      assignmentId,
      initialStatus: assignmentStatus,
      markCardRead,
      markStarted,
      markCompleted,
      onCompleted: () => toast.success('Drill complete. It is saved to your assigned work.'),
    });
    const save = workbook && userId ? createWorkbookSaver(userId, workbook) : null;
    let warned = false;
    const reply = (data: unknown) =>
      iframeRef.current?.contentWindow?.postMessage(
        { type: 'lsatu:workbook-state', workbook, user: userId, data },
        window.location.origin,
      );

    const onWorkbookMessage = async (raw: unknown) => {
      if (!workbook || !userId || !save) return false;
      const msg = parseWorkbookMessage(raw, workbook);
      if (!msg) return false;
      if (msg.kind === 'ready') {
        reply(await loadWorkbook(userId, workbook));
        return true;
      }
      const ok = await save(msg.data, msg.checked, msg.total);
      if (!ok && !warned) {
        warned = true;
        toast.error('Your work is not reaching your account right now. It is kept on this device and will be sent with your next change.');
      }
      if (ok) warned = false;
      if (workbookMilestone(msg.checked, msg.total) === 'completed') {
        await handle({ type: 'lsatu:interactive-guided-complete', score: msg.checked, total: msg.total });
      } else {
        await handle({ type: 'lsatu:interactive-guided-start' });
      }
      return true;
    };

    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.source !== iframeRef.current?.contentWindow) return;
      onWorkbookMessage(event.data)
        .then((done) => (done ? undefined : handle(event.data)))
        .catch((e: unknown) => {
          // eslint-disable-next-line no-console
          console.warn('[interactive-guided-drill] message handling failed', e);
        });
    };
    window.addEventListener('message', onMessage);
    // If the workbook asked before the student's sign-in was known, its request was not answered.
    // Send the saved work now as well; the workbook takes only the first answer it gets.
    if (workbook && userId && iframeRef.current?.contentDocument?.readyState === 'complete') {
      loadWorkbook(userId, workbook).then(reply).catch(() => undefined);
    }
    return () => window.removeEventListener('message', onMessage);
  }, [assignmentId, assignmentStatus, workbook, userId]);

  return (
    <div className="flex h-[100dvh] flex-col bg-background">
      <div className="flex shrink-0 items-center border-b border-border bg-background px-3 py-1.5">
        <button
          type="button"
          onClick={onReturn}
          className="inline-flex items-center gap-1.5 rounded px-2 py-1 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back
        </button>
      </div>
      <iframe
        ref={iframeRef}
        src={src}
        title={title}
        className="block min-h-0 w-full flex-1 border-0 bg-background"
      />
    </div>
  );
}
