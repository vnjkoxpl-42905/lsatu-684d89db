import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { toast } from 'sonner';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { buttonVariants } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { markCardRead, markCompleted, markStarted } from '@/lib/guidedDrills';
import { createInteractiveLifecycle } from '@/lib/interactiveGuidedDrill';
import { loadWorkbook, parseWorkbookMessage, saveWorkbook } from '@/lib/workbookProgress';

interface Props {
  src: string;
  srcDoc?: string;
  title: string;
  assignmentId?: string | null;
  assignmentStatus?: string | null;
  /** Set for a workbook that keeps the student's writing on their account. */
  workbook?: string | null;
  preview?: boolean;
  onReturn: () => void;
}

/**
 * Hosts self-contained interactive guided drills and relays workbook snapshots to the account.
 */
export function InteractiveGuidedDrillFrame({ src, srcDoc, title, assignmentId, assignmentStatus, workbook, preview, onReturn }: Props) {
  const iframeRef = React.useRef<HTMLIFrameElement>(null);
  const backRef = React.useRef<HTMLButtonElement>(null);
  const exitRequest = React.useRef<{ id: string; timeout: number } | null>(null);
  const [exit, setExit] = React.useState<'idle' | 'waiting' | 'confirm' | 'leaving'>('idle');
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const initialStatus = workbook ? null : assignmentStatus;
  const cancelExitRequest = React.useCallback(() => {
    if (exitRequest.current) window.clearTimeout(exitRequest.current.timeout);
    exitRequest.current = null;
  }, []);

  const requestReturn = () => {
    if (exit !== 'idle' || exitRequest.current) return;
    const frameWindow = iframeRef.current?.contentWindow;
    if (!frameWindow || !workbook || preview) {
      onReturn();
      return;
    }
    const id = crypto.randomUUID();
    const timeout = window.setTimeout(() => {
      cancelExitRequest();
      setExit('confirm');
    }, 11000);
    exitRequest.current = { id, timeout };
    setExit('waiting');
    frameWindow.postMessage({
      type: 'lsatu:workbook-exit-request', workbook, requestId: id,
    }, window.location.origin);
  };

  React.useEffect(() => {
    if (exit === 'leaving') onReturn();
  }, [exit, onReturn]);

  // Register before the srcDoc script can announce that it is ready.
  React.useLayoutEffect(() => {
    const frameWindow = iframeRef.current?.contentWindow;
    if (!frameWindow) return;
    setExit('idle');
    const handle = createInteractiveLifecycle({
      assignmentId,
      initialStatus,
      markCardRead,
      markStarted,
      markCompleted,
      onCompleted: () => toast.success('Drill complete. It is saved to your assigned work.'),
    });
    let active = true;
    let restored = false;
    let restoring = false;
    const reply = (message: Record<string, unknown>) => {
      if (active) frameWindow.postMessage({ ...message, workbook }, window.location.origin);
    };

    const onWorkbookMessage = async (raw: unknown) => {
      if (!workbook) return;
      const msg = parseWorkbookMessage(raw, workbook);
      if (!msg) return;
      if (msg.kind === 'ready') {
        if (restoring) return;
        restored = false;
        restoring = true;
        const restore = preview
          ? { status: 'preview' }
          : assignmentId && userId
            ? await loadWorkbook(assignmentId)
            : { status: 'unavailable' };
        restoring = false;
        restored = restore.status === 'ready';
        reply({ ...restore, type: 'lsatu:workbook-state', user: userId });
        return;
      }
      const result = assignmentId && userId && restored && !preview
        ? await saveWorkbook(assignmentId, msg)
        : { status: 'unavailable' };
      reply({ ...result, type: 'lsatu:workbook-save-result', requestId: msg.requestId });
    };

    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== frameWindow) return;
      const exitReply = event.data;
      if (workbook && exitRequest.current && exitReply?.type === 'lsatu:workbook-exit-result'
        && exitReply.workbook === workbook && exitReply.requestId === exitRequest.current.id
        && (exitReply.status === 'ready' || exitReply.status === 'unsaved')) {
        cancelExitRequest();
        setExit(exitReply.status === 'ready' ? 'leaving' : 'confirm');
        return;
      }
      // A workbook's assignment advances in the same server transaction as its save.
      const task = workbook ? onWorkbookMessage(event.data) : handle(event.data);
      task.catch((e: unknown) => {
        // eslint-disable-next-line no-console
        console.warn('[interactive-guided-drill] message handling failed', e);
      });
    };
    window.addEventListener('message', onMessage);
    return () => {
      active = false;
      cancelExitRequest();
      window.removeEventListener('message', onMessage);
    };
  }, [assignmentId, cancelExitRequest, initialStatus, preview, src, srcDoc, workbook, userId]);

  return (
    <div className="flex h-[100dvh] flex-col bg-background">
      <div className="flex shrink-0 items-center border-b border-border bg-background px-3 py-1.5">
        <button
          ref={backRef}
          type="button"
          onClick={requestReturn}
          aria-disabled={exit === 'waiting' || exit === 'leaving'}
          className={`inline-flex items-center gap-1.5 rounded px-2 py-1 text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring aria-disabled:opacity-60${workbook ? ' min-h-11' : ''}`}
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back
        </button>
        {workbook && <span role="status" className="ml-2 text-xs text-muted-foreground">
          {exit === 'waiting' ? 'Saving your workbook…' : ''}
        </span>}
      </div>
      <iframe
        key={workbook ? `${userId}:${assignmentId}:${Boolean(preview)}` : undefined}
        ref={iframeRef}
        src={srcDoc === undefined ? src : undefined}
        srcDoc={srcDoc}
        title={title}
        className="block min-h-0 w-full flex-1 border-0 bg-background"
      />
      <AlertDialog open={exit === 'confirm'} onOpenChange={open => { if (!open) setExit('idle'); }}>
        <AlertDialogContent className="w-[calc(100%-2rem)] rounded-lg sm:w-full" onCloseAutoFocus={event => {
          event.preventDefault();
          backRef.current?.focus();
        }}>
          <AlertDialogHeader>
            <AlertDialogTitle>Leave the workbook?</AlertDialogTitle>
            <AlertDialogDescription>
              Your latest edits may not be saved to your account yet. Stay to retry or copy your work.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-col gap-2 sm:flex-row sm:space-x-0">
            <AlertDialogCancel className={buttonVariants()}>Stay</AlertDialogCancel>
            <AlertDialogAction className={`${buttonVariants({ variant: 'outline' })} text-foreground`} onClick={onReturn}>
              Leave workbook
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
