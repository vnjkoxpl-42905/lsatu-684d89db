import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { InteractiveGuidedDrillFrame } from '@/components/drill/InteractiveGuidedDrillFrame';
import { useAuth } from '@/contexts/AuthContext';
import { useLoadedStudentWorkAcknowledgment } from '@/hooks/useStudentWorkState';
import { buildKeywordWorkbookHtml, loadKeywordWorkbookContent } from '@/lib/keywordWorkbookContent';

interface Props {
  assignmentId: string | null;
  assignmentStatus: string | null;
  studentId: string | null;
  assetPath: string;
  title: string;
  workbook: string;
  preview: boolean;
  onReturn: () => void;
}

export function ProtectedKeywordWorkbook({
  assignmentId, assignmentStatus, studentId, assetPath, title, workbook, preview, onReturn,
}: Props) {
  const { user } = useAuth();
  const canRequest = !!user?.id && (!!assignmentId || preview);
  const content = useQuery({
    queryKey: ['keyword-workbook-content', user?.id, assignmentId, preview],
    queryFn: () => loadKeywordWorkbookContent(assignmentId, preview),
    enabled: canRequest,
    gcTime: 0,
    staleTime: Infinity,
    retry: false,
  });
  const srcDoc = useMemo(
    () => content.data ? buildKeywordWorkbookHtml(content.data, window.location.origin) : null,
    [content.data],
  );

  useLoadedStudentWorkAcknowledgment({
    sourceTable: 'guided_drill_assignments',
    sourceId: assignmentId,
    studentId,
    ready: !!srcDoc && !!assignmentId,
  });

  if (canRequest && srcDoc) {
    return (
      <InteractiveGuidedDrillFrame
        key={preview ? 'preview' : assignmentId}
        src={assetPath}
        srcDoc={srcDoc}
        title={title}
        assignmentId={assignmentId}
        assignmentStatus={assignmentStatus}
        workbook={workbook}
        preview={preview}
        onReturn={onReturn}
      />
    );
  }

  const loading = canRequest && content.isPending;
  const failed = canRequest && content.isError;
  return (
    <main className="mx-auto max-w-xl space-y-4 px-6 py-12 text-foreground">
      <h1 className="text-2xl font-semibold">{title}</h1>
      {loading ? <p role="status">Opening the workbook…</p> : failed ? (
        <p role="alert">We couldn’t open the workbook. Try again in a moment.</p>
      ) : (
        <p>Open this workbook from your assigned work when it’s available.</p>
      )}
      <div className="flex flex-wrap gap-2">
        {failed && <Button onClick={() => void content.refetch()}>Try again</Button>}
        <Button variant="outline" onClick={onReturn}>Back</Button>
      </div>
    </main>
  );
}
