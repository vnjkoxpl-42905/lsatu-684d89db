import { ArrowRight, Play, SlidersHorizontal } from "lucide-react";
import "./lr-practice-home.css";

export function LrPracticeResumeRow({ label, onResume }: { label: string; onResume: () => void }) {
  return (
    <button type="button" className="lr-home-resume" onClick={onResume}>
      <span><strong>Resume your drill</strong><small>{label}</small></span>
      <ArrowRight size={18} aria-hidden />
    </button>
  );
}

export function LrPracticeActions({ onSmartDrill, onOpenBuilder }: {
  onSmartDrill: () => void;
  onOpenBuilder: () => void;
}) {
  return (
    <section className="lr-home-actions" aria-labelledby="lr-home-title">
      <h1 id="lr-home-title">Logical reasoning practice</h1>
      <div className="lr-home-choices">
        <button type="button" aria-labelledby="lr-smart-label" aria-describedby="lr-smart-description" onClick={onSmartDrill}>
          <Play size={18} aria-hidden />
          <span><strong id="lr-smart-label">Smart Drill</strong><small id="lr-smart-description">Practice questions selected for you.</small></span>
          <ArrowRight size={17} aria-hidden />
        </button>
        <button type="button" aria-labelledby="lr-builder-label" aria-describedby="lr-builder-description" onClick={onOpenBuilder}>
          <SlidersHorizontal size={18} aria-hidden />
          <span><strong id="lr-builder-label">Set up an LR drill</strong><small id="lr-builder-description">Choose question types, difficulty, or specific questions.</small></span>
          <ArrowRight size={17} aria-hidden />
        </button>
      </div>
    </section>
  );
}
