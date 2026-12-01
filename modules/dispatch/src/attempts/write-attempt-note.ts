import type { ClaimStore, Instant } from '@boxxy/model';
import type { CallRef } from '../closeouts/types.ts';
import { buildAttemptNoteChange } from './build-attempt-note-change.ts';
import { pickCallAttempt } from './pick-call-attempt.ts';
import type { NoteRefusal } from './pick-note-refusal.ts';
import { pickNoteRefusal } from './pick-note-refusal.ts';

export interface WriteAttemptNoteInput {
  readonly store: ClaimStore;
  readonly call: CallRef;
  readonly text: string;
  readonly now: Instant;
}

export type AttemptNoteAnswer =
  | { readonly kind: 'noted'; readonly seq: number }
  | { readonly kind: 'refused'; readonly reason: 'no-attempt' | NoteRefusal };

// Stores a progress note on the attempt that the call names, in the store lock, so two notes of
// one attempt never take the same number.
export function writeAttemptNote(input: WriteAttemptNoteInput): Promise<AttemptNoteAnswer> {
  return input.store.exclusive(async (tx) => {
    const latest = await tx.findAttemptBySession(input.call.session);

    const picked = pickCallAttempt(latest, input.call);

    if (picked.kind === 'refused') {
      return picked;
    }

    const notes = await tx.listAttemptNotes(picked.attempt.id);

    const refusal = pickNoteRefusal(picked.attempt.state, input.text, notes.length);

    if (refusal !== null) {
      return { kind: 'refused', reason: refusal } as const;
    }

    const seq = (notes.at(-1)?.seq ?? 0) + 1;

    await tx.applyChange(
      buildAttemptNoteChange({ attempt: picked.attempt.id, seq, at: input.now, text: input.text }),
    );

    return { kind: 'noted', seq } as const;
  });
}
