import { describe, it, expect } from 'vitest';
import {
  buildAssignedRows,
  routeWithReturnTo,
  type AssignedFeedSources,
} from './useAssignedTodoFeed';
import type { ClassroomItem } from '@/hooks/useClassroomItems';

// Regression cover for the audit's H8/H9/H10. Before this merge two builders
// answered "what is assigned to me" from overlapping-but-different tables and
// the results were disjoint, not merely inconsistent.

const EMPTY: AssignedFeedSources = {
  hw: [],
  ta: [],
  guided: [],
  activities: [],
  items: [],
};

describe('current issuance read and access projection',()=>{
  it('preserves Reading Center display classification while using a Classroom receipt identity',()=>{
    const rows=buildAssignedRows({...EMPTY,items:[item({id:'reading-center-mirror',type:'activity',source_table:'reading_center',source_id:'library',title:'Reading Center'})],access:[{source_table:'classroom_items',source_id:'reading-center-mirror',issuance:3,available:true}]});
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({kind:'activity',sourceTable:'reading_center',refId:'library',workIdentity:{sourceTable:'classroom_items',sourceId:'reading-center-mirror',issuance:3},isUnread:true});
    expect(rows[0].route).toContain('/reading-center?');
    expect(rows.filter(row=>row.sourceTable==='reading_center')).toHaveLength(1);
    expect(buildAssignedRows({...EMPTY,items:[item({id:'reading-center-mirror',type:'activity',source_table:'reading_center',source_id:'library'})],access:[{source_table:'classroom_items',source_id:'reading-center-mirror',issuance:3,available:false}]})).toEqual([]);
  });
  const hw={id:'source',question_qids:[],set_title:'Work',status:'assigned',created_at:'2026-10-28T12:00:00Z'} as never;
  const access={source_table:'homework_assignments',source_id:'source',issuance:2,available:true};
  it('does not confuse opening with progress or completion',()=>{const rows=buildAssignedRows({...EMPTY,hw:[hw],access:[access],receipts:[{...access,first_opened_at:'2026-10-28T13:00:00Z',last_opened_at:'2026-10-28T13:00:00Z',read_at:'2026-10-28T13:00:00Z'}]});expect(rows[0]).toMatchObject({status:'assigned',isUnread:false,openedAt:'2026-10-28T13:00:00Z',workIdentity:{issuance:2}});});
  it('does not carry an old receipt into a new issuance',()=>{expect(buildAssignedRows({...EMPTY,hw:[hw],access:[access],receipts:[{...access,issuance:1,first_opened_at:'old',last_opened_at:'old',read_at:'old'}]})[0].isUnread).toBe(true);});
  it('blocks raw sources when hidden, future or revoked mirror access is false',()=>{expect(buildAssignedRows({...EMPTY,hw:[hw],access:[{...access,available:false}]})).toEqual([]);expect(buildAssignedRows({...EMPTY,hw:[hw],access:[]})).toEqual([]);});
  it('keeps two practice tests distinct and resolves a legacy mirror',()=>{const tests=[{id:'pt-one',pt:141,status:'assigned',assigned_at:'2026-10-28T12:00:00Z'},{id:'pt-two',pt:142,status:'assigned',assigned_at:'2026-10-28T12:00:00Z'}];const rows=buildAssignedRows({...EMPTY,practiceTests:tests,items:[item({id:'pt-mirror',type:'practice_test',source_table:'practice_test_assignments',source_id:'practice_test:141'})]});expect(rows).toHaveLength(2);expect(rows.map(row=>row.refId).sort()).toEqual(['pt-one','pt-two']);expect(rows.find(row=>row.refId==='pt-one')?.route).toBe('/testing?pt=141');});
  it('selects newest equivalent native mirror independent of input order',()=>{const older=item({id:'old',type:'homework',source_table:'homework_assignments',source_id:'source',title:'Older',created_at:'2026-10-27T12:00:00Z'});const newer={...older,id:'new',title:'Newer',created_at:'2026-10-28T12:00:00Z'};expect(buildAssignedRows({...EMPTY,hw:[hw],items:[newer,older]})[0].title).toBe('Newer');});
});

describe('source-backed assignment section classification', () => {
  it('preserves RC homework identity through a renamed classroom mirror', () => {
    const rows = buildAssignedRows({ ...EMPTY,
      hw: [{ id: 'rc-homework', question_qids: ['PT101-S1-Q1'], set_title: 'Custom title', status: 'assigned', created_at: '2026-10-21T12:00:00Z' }] as never,
      items: [item({ id: 'rc-mirror', type: 'homework', source_table: 'homework_assignments', source_id: 'rc-homework', title: 'Teacher renamed it', metadata_json: {} })],
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ title: 'Teacher renamed it', workSection: 'rc', sourceTable: 'homework_assignments' });
  });
  it('keeps unrelated, mixed and unknown work in the global feed without calling it RC', () => {
    const rows = buildAssignedRows({ ...EMPTY,
      hw: [{ id: 'mixed', question_qids: ['PT101-S1-Q1', 'PT101-S2-Q1'], status: 'assigned', created_at: '2026-10-21T12:00:00Z' }] as never,
      activities: [{ id: 'legacy-lr', title: 'RC Read Recall', source_section: 'PT21.S3', mode: 'section', instructions: {}, status: 'assigned', created_at: '2026-10-21T11:00:00Z' }] as never,
      items: [item({ id: 'unknown', source_id: '/unknown', title: 'RC training', metadata_json: {} }), item({ id: 'conditional', source_id: '/conditional-indicators-refresher', metadata_json: { bootcamp_id: 'conditional-indicators-refresher' } })],
    });
    expect(rows).toHaveLength(4);
    expect(rows.find(row => row.refId === 'mixed')?.workSection).toBe('mixed');
    expect(rows.find(row => row.refId === 'legacy-lr')?.workSection).toBe('lr');
    expect(rows.find(row => row.key === 'ci-unknown')?.workSection).toBe('unknown');
    expect(rows.find(row => row.key === 'ci-conditional')?.workSection).toBe('lr');
  });
  it('recognizes explicit RC items and withholds source/mirror conflicts', () => {
    const rows = buildAssignedRows({ ...EMPTY,
      activities: [{ id: 'conflict', source_section: 'PT21.S3', instructions: {}, status: 'assigned', created_at: '2026-10-21T11:00:00Z' }] as never,
      items: [item({ id: 'rc', source_id: '/bootcamp/rc-engaging-with-the-passage', metadata_json: { bootcamp_id: 'rc-engaging-with-the-passage' } }),
        item({ id: 'mirror', type: 'activity', source_table: 'activity_assignments', source_id: 'conflict', metadata_json: { section_kind: 'rc' } })],
    });
    expect(rows.find(row => row.key === 'ci-rc')?.workSection).toBe('rc');
    expect(rows.find(row => row.key === 'ci-mirror')?.workSection).toBe('mixed');
  });
});

function guidedRow(over: Record<string, unknown> = {}) {
  return {
    id: 'ga-1',
    guided_drill_id: 'drill-1',
    status: 'assigned',
    assigned_at: '2026-05-22T15:31:33Z',
    guided_drill: { title: 'First Sentence Conclusions', question_count: 6, estimated_minutes: 30 },
    ...over,
  } as never;
}

function item(over: Partial<ClassroomItem> = {}): ClassroomItem {
  return {
    id: 'ci-1',
    type: 'bootcamp_module',
    title: 'Intro to LR',
    status: 'assigned',
    source_table: 'bootcamps',
    source_id: '/bootcamp/intro-to-lr',
    due_at: null,
    created_at: '2026-05-20T00:00:00Z',
    description: null,
    ...over,
  } as ClassroomItem;
}

describe('where an assigned activity opens', () => {
  const activity = (id: string, activity_id: string) => ({ id, activity_id, title: 'Activity', mode: 'stimulus', instructions: {}, status: 'assigned', created_at: '2026-10-21T11:00:00Z' });
  const mirror = (id: string) => item({ id: `mirror-${id}`, type: 'activity', source_table: 'activity_assignments', source_id: id });
  const routeOf = (activity_id: string, items: ClassroomItem[]) =>
    buildAssignedRows({ ...EMPTY, activities: [activity('a1', activity_id)] as never, items })[0].route;

  it('opens Conditional Rephrase on its practice page, with or without a classroom copy', () => {
    const general = '7946f46b-e7f8-4c60-b405-4ece9c409deb';
    expect(routeOf(general, [])).toBe('/activities/conditionals?assignment=a1');
    expect(routeOf(general, [mirror('a1')])).toBe('/activities/conditionals?assignment=a1');
  });
  it('opens every other activity on its own page', () => {
    expect(routeOf('another', [])).toBe('/activities/a1');
    expect(routeOf('another', [mirror('a1')])).toBe('/activities/a1');
  });
});

describe('H8 · one feed, not two disjoint ones', () => {
  it('shows classroom-item work and source-row work in the same list', () => {
    const rows = buildAssignedRows({
      ...EMPTY,
      guided: [guidedRow()],
      items: [item()],
    });
    const titles = rows.map((r) => r.title).sort();
    // The old split showed "Intro to LR" on one surface and the drill on the
    // other, with zero overlap.
    expect(titles).toEqual(['First Sentence Conclusions', 'Intro to LR']);
  });

  it('routes a bootcamp module to the bootcamp, not a generic detail page', () => {
    const [row] = buildAssignedRows({ ...EMPTY, items: [item()] });
    expect(row.route).toBe('/bootcamp/intro-to-lr');
    expect(row.kind).toBe('bootcamp');
  });

  it('lets a classroom item override the source row it points at', () => {
    const rows = buildAssignedRows({
      ...EMPTY,
      guided: [guidedRow()],
      items: [
        item({
          id: 'ci-2',
          type: 'drill',
          title: 'Week 3 drill',
          source_table: 'guided_drill_assignments',
          source_id: 'ga-1',
          due_at: '2026-05-30T00:00:00Z',
        }),
      ],
    });
    expect(rows).toHaveLength(1);
    // The teacher's title and due date win...
    expect(rows[0].title).toBe('Week 3 drill');
    expect(rows[0].dueAt).toBe('2026-05-30T00:00:00Z');
    // ...but it still opens the drill, and keeps the source row's subtitle.
    expect(rows[0].route).toContain('/guided/ga-1');
    expect(rows[0].subtitle).toContain('6 questions');
  });

  it('does not let a mirror mark an unfinished guided attempt complete', () => {
    const [row] = buildAssignedRows({
      ...EMPTY,
      guided: [guidedRow({ status: 'read' })],
      items: [item({
        type: 'drill',
        source_table: 'guided_drill_assignments',
        source_id: 'ga-1',
        status: 'completed',
      })],
    });
    expect(row.status).toBe('assigned');
  });

  it('does not treat notes and recaps as work', () => {
    const rows = buildAssignedRows({
      ...EMPTY,
      items: [item({ type: 'note' }), item({ id: 'ci-3', type: 'session_recap' })],
    });
    expect(rows).toEqual([]);
  });
});

describe('Repeated assignments keep their own history', () => {
  it('keeps both issued instances of the same drill', () => {
    const rows = buildAssignedRows({
      ...EMPTY,
      guided: [
        guidedRow({ id: 'e47f7ea5', assigned_at: '2026-05-22T15:31:33Z' }),
        guidedRow({ id: 'a84153c7', assigned_at: '2026-05-22T15:37:08Z' }),
      ],
    });
    expect(rows.map((row) => row.refId)).toEqual(['a84153c7', 'e47f7ea5']);
  });

  it('shows an open assignment and a separately completed one', () => {
    const rows = buildAssignedRows({
      ...EMPTY,
      guided: [
        guidedRow({ id: 'old-open', status: 'assigned', assigned_at: '2026-05-01T00:00:00Z' }),
        guidedRow({ id: 'new-done', status: 'completed', completed_at: '2026-05-23T00:00:00Z', assigned_at: '2026-05-22T00:00:00Z' }),
      ],
    });
    expect(rows.map((row) => [row.refId, row.status])).toEqual([
      ['old-open', 'assigned'],
      ['new-done', 'completed'],
    ]);
  });

  it('uses an account-saved answer, not Start click, for In progress', () => {
    const rows = buildAssignedRows({
      ...EMPTY,
      guided: [guidedRow({ id: 'clicked-start', status: 'started' }), guidedRow({ id: 'saved-answer', status: 'started' })],
      guidedEvidence: { 'saved-answer': { sessionId: 'session-1', savedAnswerCount: 1, status: 'in_progress' } },
    });
    expect(rows.find((row) => row.refId === 'clicked-start')?.status).toBe('assigned');
    expect(rows.find((row) => row.refId === 'saved-answer')?.status).toBe('in_progress');
  });

  it('uses a saved Activity response, not Start click, for In progress', () => {
    const activity = { id: 'activity-a', title: 'Spot the Relationship', subtitle: null, status: 'in_progress', created_at: '2026-09-28T00:00:00Z', completed_at: null } as never;
    expect(buildAssignedRows({ ...EMPTY, activities: [activity] })[0].status).toBe('assigned');
    expect(buildAssignedRows({ ...EMPTY, activities: [activity], activityEvidence: new Set(['activity-a']) })[0].status)
      .toBe('in_progress');
  });

  it('keeps genuinely different drills apart', () => {
    const rows = buildAssignedRows({
      ...EMPTY,
      guided: [guidedRow({ id: 'a', guided_drill_id: 'd1' }), guidedRow({ id: 'b', guided_drill_id: 'd2' })],
    });
    expect(rows).toHaveLength(2);
  });
});

describe('H10 · a guided drill returns where it was launched from', () => {
  it('carries no returnTo until a caller supplies one', () => {
    const [row] = buildAssignedRows({ ...EMPTY, guided: [guidedRow()] });
    expect(row.route).toBe('/guided/ga-1');
  });

  it('stamps the launching surface', () => {
    expect(routeWithReturnTo('/guided/ga-1', '/classroom')).toBe('/guided/ga-1?returnTo=%2Fclassroom');
    expect(routeWithReturnTo('/guided/ga-1', '/schedule')).toBe('/guided/ga-1?returnTo=%2Fschedule');
  });

  it('replaces a baked-in returnTo rather than appending a second one', () => {
    const stamped = routeWithReturnTo('/guided/ga-1?returnTo=%2Fschedule', '/classroom');
    expect(stamped).toBe('/guided/ga-1?returnTo=%2Fclassroom');
  });

  it('leaves non-guided routes alone', () => {
    expect(routeWithReturnTo('/activities/x', '/classroom')).toBe('/activities/x');
    expect(routeWithReturnTo('/bootcamp/intro-to-lr', '/classroom')).toBe('/bootcamp/intro-to-lr');
  });
});

describe('an assigned PrepTest section is sat, not marked', () => {
  const sectionHw = {
    id: 'hw-9',
    set_title: 'PT156.S4 (LR)',
    question_qids: Array.from({ length: 26 }, (_, i) => `PT156-S4-Q${i + 1}`),
    status: 'assigned',
    created_at: '2026-09-11T00:00:00Z',
    score: null,
  };
  const mixedHw = { ...sectionHw, id: 'hw-10', question_qids: ['PT156-S4-Q1', 'PT101-S2-Q3'] };

  it('opens on the directions page and completes itself', () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const [row] = buildAssignedRows({ ...EMPTY, hw: [sectionHw as any] });
    expect(row.route).toBe('/section/hw-9');
    expect(row.selfCompleting).toBe(true);
  });

  it('continues a protected RC assignment from its source despite a stale mirror', () => {
    const homework = { ...sectionHw, id: 'hw-rc', section_kind: 'rc', question_qids: ['1', '2'],
      status: 'in_progress', started_at: '2026-09-12T00:00:00Z' };
    const [row] = buildAssignedRows({
      ...EMPTY,
      hw: [homework as never],
      items: [item({ type: 'homework', source_table: 'homework_assignments', source_id: 'hw-rc',
        status: 'assigned', metadata_json: { assigned_route: '/classroom/hw-rc' } })],
    });
    expect(row).toMatchObject({ route: '/testing/sections/assigned/hw-rc', selfCompleting: true,
      workSection: 'rc', status: 'in_progress' });
  });

  it('keeps the classroom page and Mark done for a mixed set', () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const [row] = buildAssignedRows({ ...EMPTY, hw: [mixedHw as any] });
    expect(row.route).toBe('/classroom/hw-10');
    expect(row.selfCompleting).toBeFalsy();
  });

  it('survives the classroom_items mirror written with the old route', () => {
    const rows = buildAssignedRows({
      ...EMPTY,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      hw: [sectionHw as any],
      items: [
        item({
          id: 'ci-9',
          type: 'homework',
          title: 'PT156.S4 (LR)',
          source_table: 'homework_assignments',
          source_id: 'hw-9',
          metadata_json: { assigned_route: '/classroom/hw-9' },
        }),
      ],
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].route).toBe('/section/hw-9');
    expect(rows[0].selfCompleting).toBe(true);
  });
});

describe('homework progress requires a saved answer', () => {
  it('does not count first-question render or a completed mirror as completion', () => {
    const homework = { id: 'hw-opened', set_title: 'LR homework', question_qids: ['PT101-S2-Q1'], status: 'in_progress', completed_at: null, created_at: '2026-09-28T00:00:00Z', score: null };
    const [row] = buildAssignedRows({
      ...EMPTY,
      hw: [homework as never],
      items: [item({ type: 'homework', source_table: 'homework_assignments', source_id: 'hw-opened', status: 'completed' })],
    });
    expect(row.status).toBe('assigned');
  });
});

describe('weekly plan source status', () => {
  const planMirror = item({
    id: 'ci-plan',
    type: 'weekly_plan_task',
    source_table: 'weekly_plan_items',
    source_id: 'plan-task-1',
  });

  it('uses the plan item after either side of the mirror becomes stale', () => {
    expect(buildAssignedRows({
      ...EMPTY,
      items: [{ ...planMirror, status: 'assigned' }],
      weeklyPlanStatusById: { 'plan-task-1': 'completed' },
    })[0].status).toBe('completed');
    expect(buildAssignedRows({
      ...EMPTY,
      items: [{ ...planMirror, status: 'completed' }],
      weeklyPlanStatusById: { 'plan-task-1': 'assigned' },
    })[0].status).toBe('assigned');
    expect(buildAssignedRows({
      ...EMPTY,
      items: [{ ...planMirror, status: 'completed' }],
      weeklyPlanStatusById: { 'plan-task-1': 'in_progress' },
    })[0].status).toBe('in_progress');
  });

  it('withholds plan mirrors until their source is read, and omits missing or skipped sources', () => {
    expect(buildAssignedRows({ ...EMPTY, items: [planMirror] })).toEqual([]);
    expect(buildAssignedRows({ ...EMPTY, items: [planMirror], weeklyPlanStatusById: {} })).toEqual([]);
    expect(buildAssignedRows({
      ...EMPTY,
      items: [planMirror],
      weeklyPlanStatusById: { 'plan-task-1': 'skipped' },
    })).toEqual([]);
  });

  it('does not hide other work while weekly plan status is unavailable', () => {
    const rows = buildAssignedRows({ ...EMPTY, items: [planMirror, item({ id: 'ci-bootcamp' })] });
    expect(rows.map((row) => row.kind)).toEqual(['bootcamp']);
  });
});


it('keeps mirror identity and confirmed completion while labeling unavailable saved progress', () => {
  const rows = buildAssignedRows({ ...EMPTY,
    guided: [guidedRow(), guidedRow({ id: 'complete', status: 'completed', completed_at: '2026-09-30T00:00:00Z' })],
    items: [item({ type: 'drill', source_table: 'guided_drill_assignments', source_id: 'ga-1' })],
    assignmentEvidenceUnavailable: true,
  });
  expect(rows.find(row => row.refId === 'ga-1')).toMatchObject({ key: 'ci-ci-1', progressUnverified: true });
  expect(rows.find(row => row.refId === 'complete')).toMatchObject({ status: 'completed' });
  expect(rows.find(row => row.refId === 'complete')?.progressUnverified).toBeUndefined();
});

it('limits malformed record uncertainty to its issued assignment and clears it on recovery', () => {
  const inputs = { ...EMPTY, guided: [guidedRow(), guidedRow({ id: 'other' })] };
  const rows = buildAssignedRows({ ...inputs, assignmentWorkEvidence: { guided: {}, homework: {}, diagnostics: [
    { source: 'practice_sessions', family: 'guided', reason: 'invalid_record', assignmentId: 'ga-1' },
  ] } });
  expect(rows.find(row => row.refId === 'ga-1')?.progressUnverified).toBe(true);
  expect(rows.find(row => row.refId === 'other')?.progressUnverified).toBeUndefined();
  expect(buildAssignedRows({ ...inputs, assignmentWorkEvidence: { guided: {}, homework: {}, diagnostics: [] } }).some(row => row.progressUnverified)).toBe(false);
});
