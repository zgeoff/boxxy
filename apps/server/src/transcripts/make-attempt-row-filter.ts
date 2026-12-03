// An attempt's part of its session's transcript: from its start, or its claim when it never
// started, up to but not including its end. `endMs` null leaves the window open.
export interface AttemptWindow {
  readonly startMs: number;
  readonly endMs: number | null;
}

interface TimedRow {
  readonly at: number | null;
}

// A filter that takes the rows of a transcript in order, and answers whether to keep each one: a row
// whose time falls in the window, and a row with no time when the last timed row before it fell in
// the window.
export function makeAttemptRowFilter(window: AttemptWindow): (row: TimedRow) => boolean {
  let isLastTimedInside = false;

  return (row) => {
    if (row.at !== null) {
      isLastTimedInside =
        row.at >= window.startMs && (window.endMs === null || row.at < window.endMs);
    }

    return isLastTimedInside;
  };
}
