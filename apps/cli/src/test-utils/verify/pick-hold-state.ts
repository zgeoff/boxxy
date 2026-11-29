export interface ShownHoldItem {
  readonly state: string;
  readonly reason: string | null;

  // the position line, such as "build, round 1" or "hold (needs-owner), resumes at build, round 1"
  readonly position: string;
}

// A rules hold derives as `waiting`, like an open pull request does, so the position tells them
// apart. An item held for another reason matches neither answer, so a lifted check fails while any
// hold remains.
export function pickHoldState(
  shown: ShownHoldItem,
  reason: string,
): 'held' | 'lifted' | 'held for another reason' {
  const heldReason = findHeldReason(shown);

  if (heldReason === null) {
    return 'lifted';
  }

  return heldReason === reason ? 'held' : 'held for another reason';
}

function findHeldReason(shown: ShownHoldItem): string | null {
  if (shown.state === 'held') {
    return shown.reason;
  }

  return shown.state === 'waiting' && shown.position.startsWith('hold (') ? shown.reason : null;
}
