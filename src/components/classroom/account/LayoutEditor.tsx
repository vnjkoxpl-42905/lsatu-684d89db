import * as React from "react";
import { Check, Eye, EyeOff, Loader2, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { useTeacherDesign } from "@/components/student693/StudentDesign";
import { useRailPrefs } from "@/hooks/useRailPrefs";
import { resolveRailGroups, type RailItem, type RailPrefs } from "@/lib/railCatalog";

// Which pages the top bar and its Menu show. Each choice saves as it is made,
// and the bar above changes with it, so there is no draft and no preview.
// Order is fixed by the bar itself; a stored order is kept but not offered.

export default function LayoutEditor() {
  const teacher = useTeacherDesign();
  const { projectedPrefs: prefs, save, saving, loading, error, retry, canSave, ownerId } = useRailPrefs();
  const [justSaved, setJustSaved] = React.useState(false);
  const savedTimer = React.useRef<number | null>(null);
  const ownerRef = React.useRef(ownerId);
  ownerRef.current = ownerId;

  React.useEffect(() => {
    setJustSaved(false);
    if (savedTimer.current) window.clearTimeout(savedTimer.current);
  }, [ownerId]);

  React.useEffect(() => {
    return () => {
      if (savedTimer.current) window.clearTimeout(savedTimer.current);
    };
  }, []);

  const commit = async (next: RailPrefs) => {
    const savingOwner = ownerId;
    setJustSaved(false);
    try {
      await save(next);
      if (ownerRef.current !== savingOwner) return;
      setJustSaved(true);
      if (savedTimer.current) window.clearTimeout(savedTimer.current);
      savedTimer.current = window.setTimeout(() => setJustSaved(false), 1600);
    } catch {
      if (ownerRef.current !== savingOwner) return;
      toast.error("Could not save your layout. Please try again.");
    }
  };

  const hidden = new Set(prefs.hidden);
  // Only rows that change this account's bar. Teachers have no My Work or
  // Schedule. A student's tests are inside Practice until Practice is hidden.
  const items = resolveRailGroups(prefs, { includeHidden: true })
    .flatMap((group) => group.items)
    .filter((item) => teacher
      ? item.id !== "my-work" && item.id !== "schedule"
      : item.id !== "testing" || hidden.has("practice"));

  const toggle = (item: RailItem) => void commit({
    ...prefs,
    hidden: hidden.has(item.id) ? prefs.hidden.filter((id) => id !== item.id) : [...prefs.hidden, item.id],
  });

  return (
    <div className="classroom-account-single">
      <div className="classroom-account-main">
        <div className="classroom-account-toolbar">
          <p>Choose the pages in your top bar. Hiding a page never removes your access to it.</p>
          <div className="classroom-account-toolbar-actions">
            <span
              className={`classroom-account-savestate${saving || justSaved ? " classroom-account-savestate-visible" : ""}`}
              aria-live="polite"
            >
              {saving ? (
                <>
                  <Loader2 size={12} className="classroom-spin" aria-hidden="true" />
                  Saving
                </>
              ) : justSaved ? (
                <>
                  <Check size={12} aria-hidden="true" />
                  Saved
                </>
              ) : null}
            </span>
            {hidden.size ? (
              <button
                type="button"
                className="classroom-account-ghost-button"
                onClick={() => void commit({ ...prefs, hidden: [] })}
                disabled={!canSave}
              >
                <RotateCcw size={12} aria-hidden="true" />
                Show every page
              </button>
            ) : null}
          </div>
        </div>

        {loading ? <p role="status">Loading your layout.</p> : null}
        {error ? (
          <div role="alert">
            <p>Your saved layout did not load. Load it again before you change it.</p>
            <button type="button" className="classroom-account-ghost-button" onClick={() => void retry()}>Try again</button>
          </div>
        ) : null}

        <section className="classroom-account-card">
          <header className="classroom-account-card-head">
            <h2>Pages</h2>
          </header>
          <ul className="classroom-account-rows">
            {items.map((item) => {
              const isHidden = hidden.has(item.id);
              return (
                <li className="classroom-account-row" key={item.id}>
                  <span className={`classroom-account-row-label${isHidden ? " classroom-account-row-hidden" : ""}`}>
                    {item.label}
                  </span>
                  {item.required ? (
                    <span className="classroom-account-row-note">Always shown</span>
                  ) : (
                    <button
                      type="button"
                      className="classroom-account-eye"
                      onClick={() => toggle(item)}
                      disabled={!canSave}
                      aria-label={isHidden ? `Show ${item.label}` : `Hide ${item.label}`}
                    >
                      {isHidden ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                      {isHidden ? "Hidden" : "Shown"}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}
