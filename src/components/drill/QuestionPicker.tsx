import { useState, useEffect, useMemo, useRef } from 'react';
import './lr-builder.css';
import {
  parseSpec,
  parseExactRefs,
  type SpecIssue,
  type SpecVocabulary,
} from '@/lib/drillSpecParser';
import { encodeLRFilterState } from '@/lib/drillFilterCodec';
import { useAuth } from '@/contexts/AuthContext';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ArrowLeft, ChevronDown, X, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { TypeDrillConfig } from '@/types/drill';
import type { QuestionManifest, LRQuestion } from '@/lib/questionLoader';
import { questionBank, CANONICAL_QTYPES } from '@/lib/questionLoader';
import { getFeatureFamiliesWithFallback } from '@/lib/questionFeatureFamilies';
import {
  createEmptyLRDrillFilters,
  filterLRQuestions,
  getLRDrillContextualOptionCounts,
  getVisibleLRDrillOptions,
  type LRDrillFilters,
} from '@/lib/lrDrillFilters';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetFooter } from '@/components/ui/sheet';
import { useToast } from '@/hooks/use-toast';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useSavedSets } from '@/hooks/useSavedSets';
import { Bookmark } from 'lucide-react';
import { recordExposures } from '@/lib/questionExposure';
import { LrQuestionInspectList } from './LrQuestionInspectList';
import { LrBuilderField, LrBuilderOption } from './LrBuilderField';
import { composeLRDrillSet, getLRDrillSetAvailability } from '@/lib/lrDrillSetComposition';

interface QuestionPickerProps {
  manifest: QuestionManifest;
  onStartDrill: (config: TypeDrillConfig) => void;
  onCancel: () => void;
}

type FilterState = LRDrillFilters;

const REASONING_TYPE_LABELS: Record<string, string> = {
  'Conditional Reasoning': 'Conditional Logic',
  Causation: 'Causation',
  'Comparative Reasoning': 'Comparison',
};
const ALL_DIFFICULTIES = [1, 2, 3, 4, 5] as const;
const DIFFICULTY_GROUPS = [
  { label: 'Easy', values: [1, 2] },
  { label: 'Medium', values: [3] },
  { label: 'Hard', values: [4, 5] },
];
const QTYPE_GROUP_LABELS: Record<string, string> = {
  'ASSUMPTION / OBJECTION': 'Assumption / Objection',
  INFERENCE: 'Inference',
  MATCH: 'Match',
  OTHER: 'Other',
};
/** Same ceiling as the largest size "Pick for me" offers. */
const MAX_CHOSEN_QUESTIONS = 25;
const NO_PICKS: ReadonlySet<string> = new Set();
const difficultyLabel = (difficulty: number) => difficulty <= 2 ? 'Easy' : difficulty === 3 ? 'Medium' : 'Hard';

/**
 * Fixed column widths, border-box, each including the shared cell's 32px
 * horizontal padding. Sized against real content, not headers:
 * Type must clear a ~92px badge, so 128 is its floor, not a preference.
 */
const COL = {
  select: 48,
  pt: 84,
  section: 76,
  qnum: 52,
  type: 164,
  level: 100,
} as const;

const FIXED_COLS_WIDTH = Object.values(COL).reduce((sum, width) => sum + width, 0);
const STEM_MIN_WIDTH = 204;

/**
 * Narrowest the table may get before it scrolls rather than crushing the stem.
 */
const TABLE_MIN_WIDTH = FIXED_COLS_WIDTH + STEM_MIN_WIDTH;

const reasoningTypeLabel = (value: string): string => REASONING_TYPE_LABELS[value] ?? value;

function getSearchMode(value: string): 'text' | 'exact' | 'range' {
  const text = value.trim();
  if (/\.s\d+\.q\d+/i.test(text)) return 'exact';
  if (!/^pt\d+-s\d+-q\d+$/i.test(text) && /^(?:pt\s*\d|[sq]\s*\d)/i.test(text)) return 'range';
  return 'text';
}

export function QuestionPicker({ manifest, onStartDrill, onCancel }: QuestionPickerProps) {
  const { user } = useAuth();
  const { toast } = useToast();
  
  // Filter state
  const [filters, setFilters] = useState<FilterState>(() => createEmptyLRDrillFilters());
  const [discoverySearch, setDiscoverySearch] = useState('');
  /* Two separate ways to build a drill. "auto" samples from the settings;
     "manual" is exactly the questions the student adds, nothing else. */
  const [mode, setMode] = useState<'auto' | 'manual'>('auto');
  const isManual = mode === 'manual';
  const [moreFiltersOpen, setMoreFiltersOpen] = useState(false);
  
  // Selection state
  const [selectedQids, setSelectedQids] = useState<Set<string>>(new Set());
  const [searchIssues, setSearchIssues] = useState<SpecIssue[]>([]);

  // Item N (Wave 4) — Save set dialog (used by both selection and preview branches)
  const { save: saveSetMut } = useSavedSets();
  const [saveDialogOpen, setSaveDialogOpen] = useState(false);
  const [saveDialogName, setSaveDialogName] = useState('');
  
  // Table state
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 25;

  // Target set size for Generate
  const [setSize, setSetSize] = useState<number>(manifest.totalQuestions >= 10 ? 10 : 5);
  const setSizeOptions = [5, 10, 15, 25];

  // Materialized preview of a generated set (exact qids that would launch),
  // stamped with the composition it was drawn from. It is the active preview
  // only while that composition is unchanged, so a stale preview can never
  // launch even in the render before an effect would have cleared it.
  const [previewSnapshot, setPreviewSnapshot] = useState<{ key: string; qids: string[] } | null>(null);
  const [previewDialogOpen, setPreviewDialogOpen] = useState(false);
  /* Set synchronously on launch: a double click lands before the parent
     navigates away, and each call would start its own run. */
  const launchingRef = useRef(false);
  const viewQuestionsRef = useRef<HTMLButtonElement>(null);
  const pendingPreviewFocusRef = useRef(false);
  const pendingEditFocusRef = useRef(false);
  const questionSearchRef = useRef<HTMLInputElement>(null);

  // Drawer state — single qid open at a time
  const [drawerQid, setDrawerQid] = useState<string | null>(null);
  /** The one element that owns horizontal overflow. Asserted by the geometry suite. */
  const tableScrollerRef = useRef<HTMLDivElement>(null);
  const [revealAnswer, setRevealAnswer] = useState(false);
  
  // Available options
  const allPTs = useMemo(() => 
    Array.from(new Set(manifest.sections.map(s => s.pt))).sort((a, b) => a - b),
    [manifest]
  );
  
  const [featureSearch, setFeatureSearch] = useState('');

  const allReasoningTypes = useMemo(
    () => Object.keys(manifest.byReasoningType || {}).sort(),
    [manifest],
  );
  const allQuestionFeatures = useMemo(
    () => Object.keys(manifest.byFeature || {}).sort(),
    [manifest],
  );
  const featureFamilies = useMemo(
    () => getFeatureFamiliesWithFallback(allQuestionFeatures),
    [allQuestionFeatures],
  );
  const allSections = useMemo(
    () =>
      Object.keys(manifest.bySection || {})
        .map((s) => Number(s))
        .filter((n) => Number.isFinite(n))
        .sort((a, b) => a - b),
    [manifest],
  );

  const allQuestions = useMemo(() => questionBank.getAllQuestions(), []);
  const questionByAddress = useMemo(
    () => new Map(allQuestions.map((question) => [
      `${question.pt}.${question.section}.${question.qnum}`,
      question,
    ])),
    [allQuestions],
  );

  const contextualCounts = useMemo(
    () => ({
      prepTests: getLRDrillContextualOptionCounts(allQuestions, filters, 'prepTests', allPTs),
      sections: getLRDrillContextualOptionCounts(allQuestions, filters, 'sections', allSections),
      questionTypes: getLRDrillContextualOptionCounts(
        allQuestions,
        filters,
        'questionTypes',
        CANONICAL_QTYPES.allTypes,
      ),
      reasoningTypes: getLRDrillContextualOptionCounts(
        allQuestions,
        filters,
        'reasoningTypes',
        allReasoningTypes,
      ),
      questionFeatures: getLRDrillContextualOptionCounts(
        allQuestions,
        filters,
        'questionFeatures',
        allQuestionFeatures,
      ),
      difficulties: getLRDrillContextualOptionCounts(
        allQuestions,
        filters,
        'difficulties',
        ALL_DIFFICULTIES,
      ),
    }),
    [allPTs, allQuestionFeatures, allQuestions, allReasoningTypes, allSections, filters],
  );

  const visiblePTs = useMemo(
    () => getVisibleLRDrillOptions(allPTs, filters.prepTests, contextualCounts.prepTests),
    [allPTs, contextualCounts.prepTests, filters.prepTests],
  );
  const visibleSections = useMemo(
    () => getVisibleLRDrillOptions(allSections, filters.sections, contextualCounts.sections),
    [allSections, contextualCounts.sections, filters.sections],
  );
  const specVocabulary = useMemo<SpecVocabulary>(
    () => ({
      prepTests: allPTs,
      sections: allSections,
      maxQuestionNumber: allQuestions.reduce((max, question) => Math.max(max, question.qnum), 0) || 26,
    }),
    [allPTs, allSections, allQuestions],
  );
  const searchMode = getSearchMode(discoverySearch);
  const exactSearch = useMemo(
    () => searchMode === 'exact' ? parseExactRefs(discoverySearch) : null,
    [discoverySearch, searchMode],
  );

  const applySearchInput = () => {
    const text = discoverySearch.trim();
    if (!text || searchMode === 'text') return;
    if (searchMode === 'exact') {
      const parsed = parseExactRefs(text);
      if (!parsed.ok) {
        setSearchIssues(parsed.issues);
        return;
      }
      const missing = parsed.refs.filter((ref) => !questionByAddress.has(`${ref.pt}.${ref.section}.${ref.qnum}`));
      if (missing.length > 0) {
        setSearchIssues([{ kind: 'unknown-value', token: missing.map((ref) => ref.label).join(', '), message: 'Nothing was added. Check your question references.' }]);
        return;
      }
      setSelectedQids((previous) => new Set([
        ...previous,
        ...parsed.refs.map((ref) => questionByAddress.get(`${ref.pt}.${ref.section}.${ref.qnum}`)!.qid),
      ]));
      setDiscoverySearch('');
      setSearchIssues([]);
      return;
    }
    const result = parseSpec(text, specVocabulary);
    setSearchIssues(result.issues);
    if (!result.ok) return;
    setFilters((previous) => ({ ...previous, ...result.spec }));
    setCurrentPage(1);
    setDiscoverySearch('');
  };

  // Filter and paginate questions
  const filteredQuestions = useMemo(() => filterLRQuestions(allQuestions, filters), [allQuestions, filters]);
  const visibleQuestions = useMemo(
    () => searchMode === 'exact' && exactSearch?.ok
      ? exactSearch.refs.map((ref) => questionByAddress.get(`${ref.pt}.${ref.section}.${ref.qnum}`)).filter((question): question is LRQuestion => Boolean(question))
      : searchMode === 'range' || !discoverySearch.trim()
      ? filteredQuestions
      : filterLRQuestions(filteredQuestions, { ...createEmptyLRDrillFilters(), searchQuery: discoverySearch }),
    [filteredQuestions, discoverySearch, searchMode, exactSearch, questionByAddress],
  );
  const totalCount = visibleQuestions.length;
  
  // Paginated questions
  const paginatedQuestions: LRQuestion[] = useMemo(() => {
    const startIndex = (currentPage - 1) * pageSize;
    const endIndex = startIndex + pageSize;
    
    return visibleQuestions.slice(startIndex, endIndex);
  }, [visibleQuestions, currentPage, pageSize]);
  
  const totalPages = Math.ceil(totalCount / pageSize);
  
  // Toggle filter chip
  const toggleFilter = <K extends keyof FilterState>(
    key: K,
    value: FilterState[K] extends (infer U)[] ? U : never
  ) => {
    setFilters(prev => {
      const current = prev[key] as unknown[];
      const newValue = current.includes(value)
        ? current.filter(v => v !== value)
        : [...current, value];
      return { ...prev, [key]: newValue };
    });
    setCurrentPage(1); // Reset to first page
  };
  
  const clearArrayFilter = (
    key: 'prepTests' | 'sections' | 'questionNumbers' | 'questionTypes' | 'reasoningTypes' | 'questionFeatures' | 'difficulties',
  ) => {
    setFilters((prev) => ({ ...prev, [key]: [] }));
    setCurrentPage(1);
  };

  const clearAllFilters = () => {
    setFilters(createEmptyLRDrillFilters());
    setDiscoverySearch('');
    setSearchIssues([]);
    setFeatureSearch('');
    setCurrentPage(1);
  };
  
  // Toggle question selection
  const toggleQuestion = (qid: string) => {
    setSelectedQids(prev => {
      const next = new Set(prev);
      if (next.has(qid)) {
        next.delete(qid);
      } else {
        next.add(qid);
      }
      return next;
    });
  };
  
  const availability = getLRDrillSetAvailability(NO_PICKS, filteredQuestions, setSize);
  const tooManyChosen = selectedQids.size > MAX_CHOSEN_QUESTIONS;
  const canGenerate = availability.missingCount === 0;
  const drillHint = isManual
    ? selectedQids.size === 0
      ? 'Add questions from the list.'
      : tooManyChosen
      ? `A drill holds up to ${MAX_CHOSEN_QUESTIONS} questions. Remove ${selectedQids.size - MAX_CHOSEN_QUESTIONS} to start.`
      : null
    : canGenerate
    ? null
    : 'Choose fewer questions, or broaden your choices.';
  
  const hasAnyFilter =
    filters.prepTests.length > 0 ||
    filters.questionTypes.length > 0 ||
    filters.reasoningTypes.length > 0 ||
    filters.questionFeatures.length > 0 ||
    filters.sections.length > 0 ||
    filters.difficulties.length > 0 ||
    discoverySearch.trim() !== '' ||
    filters.questionNumbers.length > 0;

  // Everything that decides which questions a generated preview may contain.
  // Search and hand-added questions belong to the other mode.
  const autoKey = JSON.stringify({ filters, setSize });
  const generatedQids = previewSnapshot?.key === autoKey ? previewSnapshot.qids : null;
  const previewIsStale = !isManual && previewSnapshot !== null && generatedQids === null;
  // Hand-picked questions are their own preview: the list is already exact.
  const previewedQids = isManual
    ? selectedQids.size > 0 && !tooManyChosen ? Array.from(selectedQids) : null
    : generatedQids;
  const launchKey = `${mode}:${isManual ? Array.from(selectedQids).join(',') : autoKey}`;

  // Draw the drill from the filtered pool.
  const handleGeneratePreview = () => {
    const sample = composeLRDrillSet(
      NO_PICKS,
      allQuestions,
      filteredQuestions,
      setSize,
      questionBank.shuffleQuestions,
    );
    if (!sample) {
      toast({
        title: "Adjust your drill",
        description: drillHint ?? "Check your choices.",
        variant: "destructive",
      });
      return;
    }
    launchingRef.current = false;
    pendingPreviewFocusRef.current = true;
    setPreviewSnapshot({ key: autoKey, qids: sample.map((q) => q.qid) });
  };

  useEffect(() => {
    if (isManual && pendingEditFocusRef.current) {
      pendingEditFocusRef.current = false;
      questionSearchRef.current?.focus();
    }
    if (previewedQids && pendingPreviewFocusRef.current) {
      pendingPreviewFocusRef.current = false;
      viewQuestionsRef.current?.focus();
    }
  }, [previewedQids, isManual]);

  // Hand the generated drill over to "I'll choose", where it can be edited.
  const handleEditPreview = () => {
    if (!generatedQids || generatedQids.length === 0) return;
    pendingEditFocusRef.current = true;
    setSelectedQids(new Set(generatedQids));
    setMode('manual');
  };

  // The displayed preview is the launch contract. A filter or selection change
  // invalidates it, so nothing can silently resample after review.
  const handleLaunch = () => {
    if (launchingRef.current) return;
    const previewQuestions = previewedQids?.map((qid) => questionBank.getQuestion(qid)) ?? [];
    if (
      previewQuestions.length === 0 ||
      previewQuestions.length !== (isManual ? selectedQids.size : setSize) ||
      previewQuestions.some((question) => !question) ||
      new Set(previewedQids).size !== previewQuestions.length
    ) {
      toast({ title: 'Preview your drill first', description: 'Preview your questions before starting.', variant: 'destructive' });
      return;
    }
    const questionsToUse = previewQuestions as LRQuestion[];
    launchingRef.current = true;
    
    const qtypes = Array.from(new Set(questionsToUse.map(q => q.qtype)));
    const difficulties = Array.from(new Set(questionsToUse.map(q => q.difficulty)));
    const pts = Array.from(new Set(questionsToUse.map(q => q.pt)));
    
    const config: TypeDrillConfig = {
      qtypes,
      difficulties,
      pts,
      count: questionsToUse.length,
      selectedQids: questionsToUse.map(q => q.qid),
      // In "I'll choose" these only narrow the list being browsed, so they say
      // nothing true about the drill.
      qfeatures: !isManual && filters.questionFeatures.length > 0 ? [...filters.questionFeatures] : undefined,
      reasoningTypes: !isManual && filters.reasoningTypes.length > 0 ? [...filters.reasoningTypes] : undefined,
      sections: !isManual && filters.sections.length > 0 ? [...filters.sections] : undefined,
      searchQuery: undefined,
      // No question-number metadata. `selectedQids` above already carries the
      // resolved set, so passing it would duplicate state the runner does not
      // read — and `TypeDrillConfig`'s field is a scalar that cannot hold the
      // list this builder can now express.
    };

    // Wave 3 / Item A — record exposures for the questions we're about to
    // serve so Smart Drill and the other generators exclude them from the
    // user's recent-500 window.
    if (user?.id && config.selectedQids && config.selectedQids.length > 0) {
      recordExposures(user.id, config.selectedQids).catch((e) =>
        console.error('[QuestionPicker] recordExposures failed', e),
      );
    }

    onStartDrill(config);
  };
  
  // A changed drill closes the inspect dialog and may be launched afresh.
  useEffect(() => {
    launchingRef.current = false;
    setPreviewDialogOpen(false);
  }, [launchKey]);

  // Reset reveal toggle whenever a different drawer opens
  useEffect(() => {
    setRevealAnswer(false);
  }, [drawerQid]);

  // Clear selection
  const clearSelection = () => {
    setSelectedQids(new Set());
    toast({
      title: "Selection cleared",
      description: "All selected questions have been removed.",
    });
  };
  
  const selectedDifficultyLabels = DIFFICULTY_GROUPS
    .filter((group) => group.values.every((value) => filters.difficulties.includes(value)))
    .map((group) => group.label);
  const hasPreview = !!previewedQids && previewedQids.length > 0;
  const isOffered = <T,>(counts: ReadonlyMap<T, number>, chosen: readonly T[], value: T) =>
    (counts.get(value) ?? 0) > 0 || chosen.includes(value);

  const questionTypeField = (
    <LrBuilderField
      key="types"
      label="Question type"
      choices={filters.questionTypes}
      active={filters.questionTypes.length > 0}
      onClear={() => clearArrayFilter('questionTypes')}
      panelClassName="lr-field-panel-types"
    >
      {CANONICAL_QTYPES.groups.map((group) => {
        const types = group.types.filter((qtype) => isOffered(contextualCounts.questionTypes, filters.questionTypes, qtype));
        if (types.length === 0) return null;
        const groupLabel = QTYPE_GROUP_LABELS[group.name] ?? group.name;
        return (
          <div key={group.name} className="lr-option-group" role="group" aria-label={groupLabel}>
            <p aria-hidden>{groupLabel}</p>
            {types.map((qtype) => (
              <LrBuilderOption key={qtype} id={`qtype-${qtype}`} label={qtype} checked={filters.questionTypes.includes(qtype)} onToggle={() => toggleFilter('questionTypes', qtype)} />
            ))}
          </div>
        );
      })}
    </LrBuilderField>
  );

  const difficultyField = (
    <LrBuilderField
      key="difficulty"
      label="Difficulty"
      choices={selectedDifficultyLabels.length === DIFFICULTY_GROUPS.length ? [] : selectedDifficultyLabels}
      active={filters.difficulties.length > 0}
      onClear={() => clearArrayFilter('difficulties')}
    >
      {DIFFICULTY_GROUPS.filter((group) => group.values.some((value) => isOffered(contextualCounts.difficulties, filters.difficulties, value))).map((group) => {
        const checked = group.values.every((value) => filters.difficulties.includes(value));
        return (
          <LrBuilderOption
            key={group.label}
            id={`difficulty-${group.label.toLowerCase()}`}
            label={group.label}
            checked={checked}
            onToggle={() => {
              setFilters((previous) => ({
                ...previous,
                difficulties: checked
                  ? previous.difficulties.filter((value) => !group.values.includes(value))
                  : [...new Set([...previous.difficulties, ...group.values])],
              }));
              setCurrentPage(1);
            }}
          />
        );
      })}
    </LrBuilderField>
  );

  const prepTestField = (
    <LrBuilderField
      key="preptests"
      label="PrepTest"
      choices={filters.prepTests.map((pt) => `PT ${pt}`)}
      active={filters.prepTests.length > 0}
      onClear={() => clearArrayFilter('prepTests')}
      panelClassName="lr-field-panel-numbers"
    >
      <div className="lr-option-numbers">
        {visiblePTs.map((pt) => (
          <button
            key={pt}
            id={`pt-${pt}`}
            type="button"
            role="checkbox"
            aria-checked={filters.prepTests.includes(pt)}
            aria-label={`PrepTest ${pt}`}
            onClick={() => toggleFilter('prepTests', pt)}
          >
            {pt}
          </button>
        ))}
      </div>
    </LrBuilderField>
  );

  const sectionField = (
    <LrBuilderField
      key="sections"
      label="Section"
      choices={filters.sections.map((section) => `Section ${section}`)}
      active={filters.sections.length > 0}
      onClear={() => clearArrayFilter('sections')}
    >
      {visibleSections.map((section) => (
        <LrBuilderOption key={section} id={`section-${section}`} label={`Section ${section}`} checked={filters.sections.includes(section)} onToggle={() => toggleFilter('sections', section)} />
      ))}
    </LrBuilderField>
  );

  const reasoningField = (
    <LrBuilderField
      key="reasoning"
      label="Reasoning"
      choices={filters.reasoningTypes.map(reasoningTypeLabel)}
      active={filters.reasoningTypes.length > 0}
      onClear={() => clearArrayFilter('reasoningTypes')}
    >
      {allReasoningTypes.filter((type) => isOffered(contextualCounts.reasoningTypes, filters.reasoningTypes, type)).map((type) => (
        <LrBuilderOption key={type} id={`rt-${type}`} label={reasoningTypeLabel(type)} checked={filters.reasoningTypes.includes(type)} onToggle={() => toggleFilter('reasoningTypes', type)} />
      ))}
    </LrBuilderField>
  );

  const featureField = (
    <LrBuilderField
      key="features"
      label="Question features"
      choices={filters.questionFeatures}
      active={filters.questionFeatures.length > 0}
      onClear={() => clearArrayFilter('questionFeatures')}
    >
      <div className="lr-option-search">
        <Search className="h-4 w-4" aria-hidden />
        <Input placeholder="Type to find one" aria-label="Search question features" value={featureSearch} onChange={(event) => setFeatureSearch(event.target.value)} />
      </div>
      {featureFamilies.map((family) => {
        const query = featureSearch.trim().toLowerCase();
        const features = family.features.filter((feature) =>
          isOffered(contextualCounts.questionFeatures, filters.questionFeatures, feature) &&
          (!query || feature.toLowerCase().includes(query) || family.label.toLowerCase().includes(query)),
        );
        if (features.length === 0) return null;
        return (
          <div key={family.id} className="lr-option-group" role="group" aria-label={family.label}>
            <p aria-hidden>{family.label}</p>
            {features.map((feature) => (
              <LrBuilderOption key={feature} id={`feat-${feature}`} label={feature} checked={filters.questionFeatures.includes(feature)} onToggle={() => toggleFilter('questionFeatures', feature)} />
            ))}
          </div>
        );
      })}
    </LrBuilderField>
  );

  const mainFields = isManual
    ? [questionTypeField, difficultyField, prepTestField, sectionField]
    : [questionTypeField, difficultyField];
  const moreFields = isManual
    ? [reasoningField, featureField]
    : [prepTestField, sectionField, reasoningField, featureField];
  // A closed "More options" still has to admit that something in it is set.
  const moreFieldsSet = [
    ...(isManual ? [] : [filters.prepTests, filters.sections]),
    filters.reasoningTypes,
    filters.questionFeatures,
  ].filter((values) => values.length > 0).length;

  return (
    <div className="lr-builder @container flex flex-col h-full">
      <header className="lr-builder-header">
        <h1>Build an LR drill</h1>
        <Button variant="ghost" onClick={onCancel} className="gap-2"><ArrowLeft className="h-4 w-4" aria-hidden /> Back to practice</Button>
      </header>
      <div className="lr-builder-layout">
        <Card className="lr-builder-settings" data-mode={mode}>
          <fieldset className="lr-mode">
            <legend>Questions</legend>
            <div className="lr-mode-options">
              {([['auto', 'Pick for me'], ['manual', "I'll choose"]] as const).map(([value, label]) => (
                <label key={value} data-checked={mode === value}>
                  <input type="radio" name="lr-builder-mode" value={value} checked={mode === value} onChange={() => setMode(value)} />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>

          <div className="lr-fields">{mainFields}</div>

          <div className="lr-more">
            <button type="button" className="lr-builder-disclosure" aria-expanded={moreFiltersOpen} aria-controls="lr-more-filters" onClick={() => setMoreFiltersOpen((open) => !open)}>
              More options{!moreFiltersOpen && moreFieldsSet > 0 ? ` (${moreFieldsSet} set)` : ''}<ChevronDown className="h-4 w-4" aria-hidden />
            </button>
            {hasAnyFilter && <Button type="button" variant="ghost" size="sm" onClick={clearAllFilters}>Reset</Button>}
          </div>
          {moreFiltersOpen && <div id="lr-more-filters" className="lr-fields">{moreFields}</div>}

          {filters.questionNumbers.length > 0 && (
            <button type="button" className="lr-number-choice" onClick={() => clearArrayFilter('questionNumbers')} aria-label={`Clear question numbers ${filters.questionNumbers.join(', ')}`}>
              Question {filters.questionNumbers.join(', ')}<X className="h-3.5 w-3.5" aria-hidden />
            </button>
          )}

          {isManual && (
            <div className="lr-browse">
              <div className="relative">
                <Search className="pointer-events-none absolute left-4 top-3.5 h-4 w-4 text-white/65" aria-hidden />
                <Input
                  ref={questionSearchRef}
                  type="search"
                  placeholder="Find a question"
                  value={discoverySearch}
                  onChange={(event) => {
                    setDiscoverySearch(event.target.value);
                    setSearchIssues([]);
                    setCurrentPage(1);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && searchMode !== 'text') {
                      event.preventDefault();
                      applySearchInput();
                    }
                  }}
                  className="drill-setup-search h-11 pl-11 pr-11 text-sm"
                  aria-label="Find questions by text or PrepTest reference"
                  aria-invalid={searchIssues.length > 0}
                  aria-describedby={searchIssues.length > 0 ? 'search-errors' : undefined}
                />
                {discoverySearch && (
                  <button
                    type="button"
                    className="absolute right-0 top-0 inline-flex h-11 w-11 items-center justify-center rounded-full text-white/75 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                    onClick={() => { setDiscoverySearch(''); setSearchIssues([]); }}
                    aria-label="Clear question search"
                  >
                    <X className="h-4 w-4" aria-hidden />
                  </button>
                )}
              </div>
              {searchMode !== 'text' && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span>{searchMode === 'exact' ? 'Add these exact questions to your set.' : 'Use this selection.'}</span>
                  <Button type="button" variant="outline" size="sm" onClick={applySearchInput}>
                    {searchMode === 'exact'
                      ? exactSearch?.ok && exactSearch.refs.length === 1 ? 'Add question' : 'Add questions'
                      : 'Apply choices'}
                  </Button>
                </div>
              )}
              {searchIssues.length > 0 && (
                <div id="search-errors" role="alert" className="space-y-1 text-xs text-destructive">
                  <p>Nothing was added. Check the PrepTest, section and question numbers.</p>
                </div>
              )}

      {/* Results Table */}
      <Card className="flex-1 overflow-hidden flex flex-col mb-0">
        <div className="flex-1 min-h-0 flex flex-col">
          {/* One scroller, not two. `Table` already wraps itself in an
              `overflow-auto` div, so the extra `overflow-x-auto` here meant two
              nested scrollers and no single element that could be asserted on:
              the outer one reported no overflow while the inner one scrolled. */}
          <Table
            wrapperRef={tableScrollerRef}
            wrapperClassName="lr-results-wrap flex-1"
            className="lr-results-table"
            style={{ tableLayout: 'fixed', minWidth: TABLE_MIN_WIDTH }}
          >
            {/* Only the stem flexes; everything else is pinned so the table has
                a knowable minimum. Widths come from COL, which is sized against
                real content rather than headers — Type has to clear a ~92px
                badge plus 32px of cell padding, so 128 is a floor. */}
            <colgroup>
              <col style={{ width: COL.select }} />
              <col style={{ width: COL.pt }} />
              <col style={{ width: COL.section }} />
              <col style={{ width: COL.qnum }} />
              <col style={{ minWidth: STEM_MIN_WIDTH }} />
              <col style={{ width: COL.type }} />
              <col style={{ width: COL.level }} />
            </colgroup>
            <TableHeader>
              <TableRow>
                <TableHead>
                  <Checkbox
                    aria-label="Select all questions on this page"
                    checked={paginatedQuestions.length > 0 && paginatedQuestions.every(q => selectedQids.has(q.qid))
                      ? true
                      : paginatedQuestions.some(q => selectedQids.has(q.qid)) ? 'indeterminate' : false}
                    onCheckedChange={(checked) => {
                      if (checked) {
                        setSelectedQids(prev => {
                          const next = new Set(prev);
                          paginatedQuestions.forEach(q => next.add(q.qid));
                          return next;
                        });
                      } else {
                        setSelectedQids(prev => {
                          const next = new Set(prev);
                          paginatedQuestions.forEach(q => next.delete(q.qid));
                          return next;
                        });
                      }
                    }}
                  />
                </TableHead>
                <TableHead>PrepTest</TableHead>
                {/* Split on 2026-10-29 so each is labelled like its neighbours.
                    16px padding (not the cell's 32) keeps the pair to 128px. */}
                <TableHead className="px-2">Section</TableHead>
                <TableHead className="px-2">Q#</TableHead>
                <TableHead scope="col">Question</TableHead>
                <TableHead>Type</TableHead>
                <TableHead
                  
                >
                  Difficulty
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {paginatedQuestions.length === 0 ? (
                <TableRow>
                  {/* Seven columns. Under `table-layout: fixed` a colSpan
                      short of the real count would skew every width. */}
                  <TableCell colSpan={7} className="text-center py-12 text-muted-foreground">
                    {discoverySearch.trim() ? 'No questions match this search' : 'No questions match your choices'}
                  </TableCell>
                </TableRow>
              ) : (
                paginatedQuestions.map((q) => (
                  <TableRow
                    key={q.qid}
                    className={cn(
                      "h-12 cursor-pointer border-b border-border/50 transition-colors hover:bg-accent/40",
                      selectedQids.has(q.qid) && "bg-primary/5 hover:bg-primary/10"
                    )}
                    onClick={() => setDrawerQid(q.qid)}
                  >
                    <TableCell onClick={(e) => e.stopPropagation()} className="py-0">
                      <Checkbox
                        aria-label={`Select PT${q.pt} section ${q.section} question ${q.qnum}`}
                        checked={selectedQids.has(q.qid)}
                        onCheckedChange={() => toggleQuestion(q.qid)}
                      />
                    </TableCell>
                    <TableCell className="py-0 font-medium tabular-nums">{q.pt}</TableCell>
                    <TableCell className="px-2 py-0 tabular-nums">{q.section}</TableCell>
                    <TableCell className="px-2 py-0 tabular-nums">{q.qnum}</TableCell>
                    <TableCell className="lr-stem-cell py-0 text-sm">
                      <span className="lr-row-reference">PT {q.pt} &middot; S{q.section} &middot; Q{q.qnum}</span>
                      {/* The column is the clamp now; a fixed max-width here
                          would stop the stem growing with the table. */}
                      <button type="button" className="line-clamp-2 w-full text-left leading-snug" title={q.questionStem} aria-label={`Preview PT ${q.pt} section ${q.section} question ${q.qnum}`} onClick={(event) => { event.stopPropagation(); setDrawerQid(q.qid); }}>
                        {q.questionStem}
                      </button>
                      <span className="lr-row-meta">{q.qtype} &middot; {difficultyLabel(q.difficulty)}</span>
                    </TableCell>
                    <TableCell className="py-0">
                      <Badge
                        variant="outline"
                        title={q.qtype}
                        className="max-w-full px-2 py-1 text-xs font-normal whitespace-normal leading-snug"
                      >
                        {q.qtype}
                      </Badge>
                    </TableCell>
                    <TableCell className="py-0">
                      <Badge
                        variant="secondary"
                        title={difficultyLabel(q.difficulty)}
                        className="h-6 px-2 text-[11px] font-medium"
                      >
                        {difficultyLabel(q.difficulty)}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
        
        {/* Pagination */}
        {totalPages > 1 && (
          <div className="border-t p-4 flex items-center justify-between">
            <div className="text-sm text-muted-foreground">
              Page {currentPage}
            </div>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                disabled={currentPage === 1}
              >
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </Card>
            </div>
          )}
        </Card>

        <aside className="lr-builder-summary" data-testid="summary-rail" aria-label="Your drill">
          <Card className="lr-builder-summary-card">
            <h2>Your drill{hasPreview && !isManual ? ' is ready' : ''}</h2>
            {isManual ? (
              selectedQids.size > 0 && (
                <div className="lr-chosen">
                  <div className="lr-builder-count">
                    <span>{selectedQids.size} {selectedQids.size === 1 ? 'question' : 'questions'}</span>
                    <Button variant="ghost" size="sm" onClick={clearSelection}>Remove all</Button>
                  </div>
                  <ul aria-label="Questions in your drill">
                    {Array.from(selectedQids).map((qid) => {
                      const question = questionBank.getQuestion(qid);
                      if (!question) return null;
                      return (
                        <li key={qid}>
                          <span>PT {question.pt} · S{question.section} · Q{question.qnum}</span>
                          <button type="button" onClick={() => toggleQuestion(qid)} aria-label={`Remove PT${question.pt} section ${question.section} question ${question.qnum}`}><X className="h-3.5 w-3.5" aria-hidden /></button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )
            ) : (
              <div className="lr-builder-count">
                <label htmlFor="drill-set-size">Questions</label>
                <Select value={setSize.toString()} onValueChange={(value) => setSetSize(Number(value))}>
                  <SelectTrigger id="drill-set-size" className="w-24" aria-label="Number of questions"><SelectValue /></SelectTrigger>
                  <SelectContent className="drill-observatory-launcher-panel lr-builder-panel">
                    {setSizeOptions.map((number) => <SelectItem key={number} value={String(number)}>{number}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            )}
            {previewIsStale && <p className="lr-builder-note" role="status">Your choices changed. Preview your drill again before starting.</p>}
            <div className="lr-builder-actions">
              {hasPreview ? (
                <>
                  <Button onClick={handleLaunch} className="w-full">Start drill</Button>
                  <Button ref={viewQuestionsRef} type="button" variant="outline" className="w-full" onClick={() => setPreviewDialogOpen(true)}>View questions</Button>
                  <div className="lr-builder-secondary-actions">
                    {!isManual && <Button variant="ghost" onClick={handleGeneratePreview}>Choose again</Button>}
                    <Button variant="ghost" onClick={() => { setSaveDialogName(''); setSaveDialogOpen(true); }}><Bookmark className="h-4 w-4" aria-hidden /> Save set</Button>
                  </div>
                  {!isManual && <Button variant="ghost" onClick={handleEditPreview}>Edit questions</Button>}
                </>
              ) : isManual ? (
                <Button disabled className="w-full">Start drill</Button>
              ) : (
                <Button onClick={handleGeneratePreview} disabled={!canGenerate} className="w-full">Preview drill</Button>
              )}
            </div>
            {drillHint && <p className="lr-builder-note" role="status">{drillHint}</p>}
          </Card>
        </aside>
      </div>

      {/* Question Preview Drawer */}
      <Sheet open={!!drawerQid} onOpenChange={(open) => !open && setDrawerQid(null)}>
        <SheetContent side="right" className="drill-observatory-launcher-panel lr-builder-panel w-full sm:max-w-[480px] overflow-y-auto">
          {(() => {
            if (!drawerQid) return null;
            const q = questionBank.getQuestion(drawerQid);
            if (!q) return (
              <div className="text-sm text-muted-foreground">Question not found.</div>
            );
            const isSelected = selectedQids.has(q.qid);
            const tags = [
              ...(q.reasoningType || []),
              ...(q.questionFeatures || []),
            ];
            return (
              <>
                <SheetHeader>
                  <SheetTitle className="text-base">
                    PT {q.pt} · Section {q.section} · Question {q.qnum}
                  </SheetTitle>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Badge variant="outline">{q.qtype}</Badge>
                    <Badge variant="secondary">{difficultyLabel(q.difficulty)}</Badge>
                  </div>
                </SheetHeader>

                <div className="space-y-4 mt-4 text-sm">
                  {q.stimulus && (
                    <div>
                      <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1">
                        Stimulus
                      </div>
                      <div className="whitespace-pre-wrap leading-relaxed">{q.stimulus}</div>
                    </div>
                  )}

                  <div>
                    <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1">
                      Question
                    </div>
                    <div className="font-medium leading-relaxed">{q.questionStem}</div>
                  </div>

                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                      Answer choices
                    </div>
                    {(['A','B','C','D','E'] as const).map((letter) => {
                      const isCorrect = q.correctAnswer === letter;
                      return (
                        <div
                          key={letter}
                          className={cn(
                            "flex gap-3 p-2 rounded border",
                            revealAnswer && isCorrect && "border-green-500/40 bg-green-500/5"
                          )}
                        >
                          <span className="font-bold w-6 shrink-0">{letter}.</span>
                          <span className="flex-1">{q.answerChoices[letter]}</span>
                          {revealAnswer && isCorrect && (
                            <Badge variant="secondary" className="bg-green-500/15 text-green-500 shrink-0">
                              Correct
                            </Badge>
                          )}
                        </div>
                      );
                    })}
                    {!revealAnswer ? (
                      <button
                        type="button"
                        onClick={() => setRevealAnswer(true)}
                        className="text-xs text-muted-foreground hover:text-foreground underline"
                      >
                        Reveal answer
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setRevealAnswer(false)}
                        className="text-xs text-muted-foreground hover:text-foreground underline"
                      >
                        Hide answer
                      </button>
                    )}
                  </div>

                  {tags.length > 0 && (
                    <div>
                      <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1">
                        Tags
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {tags.map((t) => (
                          <Badge key={t} variant="outline" className="text-xs">{t}</Badge>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <SheetFooter className="mt-6 flex-row gap-2 sm:justify-between">
                  <Button
                    variant={isSelected ? 'outline' : 'default'}
                    onClick={() => toggleQuestion(q.qid)}
                    className="flex-1"
                  >
                    {isSelected ? 'Remove from set' : 'Add to set'}
                  </Button>
                  <Button variant="ghost" onClick={() => setDrawerQid(null)}>
                    Close
                  </Button>
                </SheetFooter>
              </>
            );
          })()}
        </SheetContent>
      </Sheet>

      <Dialog open={previewDialogOpen} onOpenChange={setPreviewDialogOpen}>
        <DialogContent onCloseAutoFocus={(event) => { event.preventDefault(); viewQuestionsRef.current?.focus(); }} className="drill-observatory-launcher-panel lr-builder-panel max-w-3xl max-h-[85vh] overflow-y-auto flex flex-col [&>button]:right-1 [&>button]:top-1 [&>button]:flex [&>button]:h-11 [&>button]:w-11 [&>button]:items-center [&>button]:justify-center">
          <DialogHeader>
            <DialogTitle>Your drill</DialogTitle>
            <DialogDescription className="sr-only">
              Questions in this drill.
            </DialogDescription>
          </DialogHeader>
          {/* The list keeps a floor so large text or a short screen cannot
              squeeze it to nothing behind the header and footer; past that
              floor the dialog itself scrolls. */}
          <div className="flex min-h-[10rem] flex-1 flex-col">
            <LrQuestionInspectList qids={previewedQids ?? []} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setPreviewDialogOpen(false)}>Back to setup</Button>
            <Button type="button" onClick={handleLaunch}>Start drill</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Item N (Wave 4) — Save Set dialog. Captures a name + persists the
          current set's question_ids + filter_state to user_saved_sets via
          the savedSets service. Saved sets surface in /practice/sets. */}
      <Dialog open={saveDialogOpen} onOpenChange={setSaveDialogOpen}>
        <DialogContent className="drill-observatory-launcher-panel lr-builder-panel">
          <DialogHeader>
            <DialogTitle>Save this set</DialogTitle>
            <DialogDescription>
              Name this set to find it in My Sets.
            </DialogDescription>
          </DialogHeader>
          <Input
            value={saveDialogName}
            onChange={(e) => setSaveDialogName(e.target.value)}
            placeholder="e.g. Hard flaw questions"
            autoFocus
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void (async () => {
                  const name = saveDialogName.trim();
                  if (!name) return;
                  const ids = previewedQids ?? [];
                  if (ids.length === 0) {
                    toast({ title: 'Nothing to save', description: 'Select or generate questions first.' });
                    return;
                  }
                  try {
                    await saveSetMut.mutateAsync({
                      name,
                      filter_state: encodeLRFilterState(isManual ? createEmptyLRDrillFilters() : filters),
                      question_ids: ids,
                    });
                    toast({ title: 'Set saved', description: `${name} is now in My Sets.` });
                    setSaveDialogOpen(false);
                    setSaveDialogName('');
                  } catch {
                    toast({
                      title: "Couldn't save set",
                      description: 'Please try again.',
                      variant: 'destructive',
                    });
                  }
                })();
              }
            }}
          />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setSaveDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={!saveDialogName.trim() || saveSetMut.isPending}
              onClick={async () => {
                const name = saveDialogName.trim();
                if (!name) return;
                const ids = previewedQids ?? [];
                if (ids.length === 0) {
                  toast({ title: 'Nothing to save', description: 'Select or generate questions first.' });
                  return;
                }
                try {
                  await saveSetMut.mutateAsync({
                    name,
                    filter_state: encodeLRFilterState(isManual ? createEmptyLRDrillFilters() : filters),
                    question_ids: ids,
                  });
                  toast({ title: 'Set saved', description: `${name} is now in My Sets.` });
                  setSaveDialogOpen(false);
                  setSaveDialogName('');
                } catch {
                  toast({
                    title: "Couldn't save set",
                    description: 'Please try again.',
                    variant: 'destructive',
                  });
                }
              }}
            >
              {saveSetMut.isPending ? 'Saving…' : 'Save'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
