import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';

/** Shown before unfinished blind review work would be lost. */
export function LeaveBlindReviewDialog({ open, keepHint = 'Submit blind review to keep them.', onStay, onLeave }: {
  open: boolean;
  /** What to do instead, so the work is kept. */
  keepHint?: string;
  onStay: () => void;
  onLeave: () => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={(next) => { if (!next) onStay(); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Leave blind review?</AlertDialogTitle>
          <AlertDialogDescription>
            Your new answers and written reasons will be lost. {keepHint}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Stay here</AlertDialogCancel>
          <AlertDialogAction onClick={onLeave}>Leave without saving</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
