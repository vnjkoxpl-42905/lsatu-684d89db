import { useEffect, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { permissionsQuery } from "@/hooks/useUserPermissions";
import { supabase } from "@/integrations/supabase/client";
import AppLoading, { AppNotice } from "@/components/common/AppLoading";
import {
  AlertDialog, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

type Notice = {
  kind: "expiration" | "restored" | "announcement";
  pause_at: string | null;
  message: string;
  revision: string;
  acknowledged_at: string | null;
};

export function StudentAccessNoticeGate({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const [acknowledged, setAcknowledged] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const noticeQuery = useQuery({
    queryKey: ["student-access-notice", user?.id],
    enabled: Boolean(user),
    refetchInterval: 15_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_student_access_notice" as never);
      if (error) throw error;
      return data as { paused: boolean; server_time: string; notice: Notice | null };
    },
  });
  // Every page behind this gate needs the account's permissions next. Ask now.
  const queryClient = useQueryClient();
  const userId = user?.id;
  useEffect(() => {
    if (userId) void queryClient.prefetchQuery(permissionsQuery(userId));
  }, [queryClient, userId]);
  const notice = noticeQuery.data?.notice;
  const remaining = notice?.pause_at && noticeQuery.data
    ? Date.parse(notice.pause_at) - Date.parse(noticeQuery.data.server_time)
    : Infinity;
  const { refetch } = noticeQuery;
  useEffect(() => {
    if (remaining <= 0 || !Number.isFinite(remaining)) return;
    const timeout = window.setTimeout(() => void refetch(), Math.min(remaining, 2_147_483_647));
    return () => window.clearTimeout(timeout);
  }, [remaining, refetch]);
  // A paused student can still message and book. Every booking route must stay
  // open, including /book/session, the link students are emailed, or the paused
  // screen's own promise ("you can still book a session") is false.
  const allowed = pathname === "/booking" || pathname === "/schedule" ||
    pathname === "/inbox" || pathname.startsWith("/inbox/") ||
    pathname.startsWith("/book/");
  if (user && !allowed && noticeQuery.isPending) return <AppLoading label="Checking your access" />;
  // Only block when we never got an answer; a failed background refresh keeps the last known state.
  if (user && !allowed && noticeQuery.isError && !noticeQuery.data) {
    return (
      <AppNotice alert title="We couldn’t check your access. Please try again.">
        <div className="app-notice-actions">
          <button type="button" onClick={() => void refetch()} disabled={noticeQuery.isFetching}>Try again</button>
          <Link to="/inbox">Messages</Link>
          <Link to="/booking">Book a session</Link>
        </div>
      </AppNotice>
    );
  }
  if (noticeQuery.data?.paused && !allowed) {
    return (
      <AppNotice title="Your LSAT U access is paused">
        <p>You can still send messages and book a session.</p>
        <div className="app-notice-actions">
          <Link to="/inbox">Messages</Link>
          <Link to="/booking">Book a session</Link>
        </div>
      </AppNotice>
    );
  }

  const open = Boolean(notice && !notice.acknowledged_at && acknowledged !== notice.revision &&
    remaining > 0 && (pathname === "/classroom" || pathname === "/classroom/"));
  const title = notice?.kind === "expiration"
    ? remaining <= 86_400_000 ? "24-hour access expiration notice" : "Your LSAT U access is expiring"
    : notice?.kind === "restored" ? "Your LSAT U access is restored" : "Notice from Joshua";

  async function acknowledge() {
    if (!notice) return;
    setSaving(true);
    setError(false);
    try {
      const result = await supabase.rpc("acknowledge_student_access_notice" as never,
        { notice_revision: notice.revision } as never);
      if (result.error) throw result.error;
      if (result.data) setAcknowledged(notice.revision);
      await noticeQuery.refetch();
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <div className={open ? "blur-sm" : undefined}>{children}</div>
      <AlertDialog open={open}>
        <AlertDialogContent onEscapeKeyDown={(event) => event.preventDefault()}>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription className="whitespace-pre-wrap break-words">
            {notice?.pause_at && (
              <span className="mb-2 block">
                {remaining <= 86_400_000 && "You have 1 day left on your subscription. "}
                Your access will pause on {new Date(notice.pause_at).toLocaleString([], {
                  dateStyle: "medium", timeStyle: "short",
                })} (your local time). You can still send messages and book a session.
              </span>
            )}
            {notice?.message}
          </AlertDialogDescription>
          {error && <p role="alert">Couldn’t save your acknowledgment. Try again.</p>}
          <AlertDialogFooter>
            <Button disabled={saving} onClick={acknowledge}>Got it</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
