/** A Reading Comprehension question's id in a live session. It says where the question is, so its name never waits for a download. */
export interface RcSpot { pt: number; section: number; qnum: number; passageId: number }

export const rcKey = (q: { preptest: number; section: number; position: number; passageId: number }) => `rc:${q.preptest}.${q.section}.${q.position}:${q.passageId}`;
export function rcIn(key: string): RcSpot | null {
  const [pt, section, qnum, passageId] = /^rc:(\d+)\.(\d+)\.(\d+):(\d+)$/.exec(key)?.slice(1).map(Number) ?? [];
  return passageId ? { pt, section, qnum, passageId } : null;
}
/** Questions with the same answer here share a passage. Nothing for Logical Reasoning. */
export const passageOf = (key: string | null | undefined) => (key && rcIn(key)?.passageId) || null;
