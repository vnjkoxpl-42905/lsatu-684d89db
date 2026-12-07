import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Regular guided drills finish in Drill.tsx, not through markCompleted (which only
// the interactive workbook frame calls). Their Classroom card must close too, or
// finished drills show as overdue to Joshua and stay on the student's To do list.
describe('regular guided drill finish', () => {
  it('closes the Classroom card after completing the assignment', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/pages/Drill.tsx'), 'utf8');
    const start = src.indexOf('const finalizeGuidedAssignment');
    const body = src.slice(start, src.indexOf('};', start));
    expect(start).toBeGreaterThan(-1);
    expect(body).toContain("status: 'completed'");
    expect(body).toContain('completeClassroomCard(guidedAssignmentId)');
  });
});
