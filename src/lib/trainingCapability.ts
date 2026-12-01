import { supabase } from '@/integrations/supabase/client';

let capability: Promise<boolean> | null = null;

/**
 * True only when the server can save a Training Sitting as training. Until the
 * managed SQL is applied the close-out writes every section as 'full-section',
 * so the setup screen must not offer the aids. Any failure reads as false.
 */
export function trainingSittingsSupported(): Promise<boolean> {
  capability ??= (async () => {
    try {
      const { data, error } = await (supabase.rpc as unknown as (fn: string) => Promise<{ data: unknown; error: unknown }>)
        .call(supabase, 'standalone_section_capability_v1');
      if (error || !data || typeof data !== 'object') return false;
      return (data as Record<string, unknown>).trainingSittings === true;
    } catch {
      return false;
    }
  })();
  const pending = capability;
  // A failed check is retried on the next setup screen rather than cached.
  void pending.then((ok) => { if (!ok && capability === pending) capability = null; });
  return pending;
}

/** Test seam. */
export function resetTrainingCapabilityForTests(): void {
  capability = null;
}

/** Dev preview seam: the preview has no server to ask. Never called in the app. */
export function setTrainingCapabilityForPreview(value: boolean): void {
  capability = Promise.resolve(value);
}
