import { attemptNoteLimits } from './constants.ts';

export type NoteRefusal = 'empty' | 'too-long' | 'too-many';

// Why a progress note can't be stored, or null when it can. `count` is how many notes the attempt
// holds already. Pure.
export function pickNoteRefusal(text: string, count: number): NoteRefusal | null {
  if (text.trim() === '') {
    return 'empty';
  }

  if (text.length > attemptNoteLimits.maxChars) {
    return 'too-long';
  }

  return count >= attemptNoteLimits.maxNotes ? 'too-many' : null;
}
