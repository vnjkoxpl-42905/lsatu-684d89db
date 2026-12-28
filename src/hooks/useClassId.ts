import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { knownClassId, readClassId } from "@/lib/classId";

/**
 * Single source of truth for resolving the current user's `class_id`.
 *
 * Pattern: look up the `students` row keyed by `user_id` and return its
 * `class_id`. If no row exists (auth trigger miss, new signup race), fall
 * back to `user.id` so writes never silently drop. The auth-provisioner
 * invariant is `class_id = user.id` today, which makes the fallback safe.
 *
 * Replaces 4 divergent inline implementations (Drill, Profile, Home,
 * RecentPerformanceWidget) — F1.10.
 */
export interface UseClassIdResult {
  /** Empty string while loading; never null. */
  classId: string;
  loading: boolean;
  error: string | null;
}

export function useClassId(): UseClassIdResult {
  const { user, authReady } = useAuth();
  const [state, setState] = useState<UseClassIdResult>(() => {
    const classId = authReady ? knownClassId(user?.id) : null;
    return { classId: classId ?? "", loading: !classId, error: null };
  });

  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setState({ classId: "", loading: false, error: null });
      return;
    }

    const remembered = knownClassId(user.id);
    if (remembered) {
      setState((now) => now.classId === remembered && !now.loading && !now.error
        ? now : { classId: remembered, loading: false, error: null });
      return;
    }

    let cancelled = false;
    (async () => {
      let classId: string | null;
      try {
        classId = await readClassId(user.id);
      } catch (failure) {
        if (cancelled) return;
        const error = (failure as { message?: string } | null)?.message ?? "students lookup failed";
        console.warn("[useClassId] students lookup failed", {
          userId: user.id,
          email: user.email,
          error,
        });
        setState({ classId: user.id, loading: false, error });
        return;
      }

      if (cancelled) return;

      if (!classId) {
        console.warn(
          "[useClassId] no students row for user; falling back to user.id",
          { userId: user.id, email: user.email },
        );
        setState({ classId: user.id, loading: false, error: null });
        return;
      }

      setState({ classId, loading: false, error: null });
    })();

    return () => {
      cancelled = true;
    };
    // email is only read for diagnostic console.warn; id change implies email change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, authReady]);

  return state;
}
