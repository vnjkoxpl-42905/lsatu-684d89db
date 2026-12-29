/**
 * Counts saves to a student's Reading Comprehension record, so a read that went
 * out early can tell whether a save has landed since and be asked for again.
 */
let inFlight = 0;
let landed = 0;

export function rcAccountWrites(): { inFlight: number; landed: number } {
  return { inFlight, landed };
}

export async function countRcWrite<T>(write: () => Promise<T>): Promise<T> {
  inFlight += 1;
  try {
    return await write();
  } finally {
    inFlight -= 1;
    // A failed reply does not prove the row was not written, so it counts too.
    landed += 1;
  }
}
