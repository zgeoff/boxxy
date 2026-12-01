import type { AttemptState } from '@boxxy/model';
import { attemptNoteLimits } from './constants.ts';

export type NoteRefusal = 'not-current' | 'empty' | 'too-long' | 'too-many';

// Why a progress note can't be stored, or null when it can. `state` is the attempt's state, and
// `count` is how many notes the attempt holds already. A settled attempt takes no more notes, so a
// retry reads the notes as they stood when the attempt ended. Pure.
export function pickNoteRefusal(
  state: AttemptState,
  text: string,
  count: number,
): NoteRefusal | null {
  if (state === 'succeeded' || state === 'failed') {
    return 'not-current';
  }

  if (text.trim() === '') {
    return 'empty';
  }

  if (text.length > attemptNoteLimits.maxChars) {
    return 'too-long';
  }

  return count >= attemptNoteLimits.maxNotes ? 'too-many' : null;
}
