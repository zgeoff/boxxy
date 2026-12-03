import { brandSchemas } from '@boxxy/model';
import type { AttemptNoteRow } from '@boxxy/model';
import { buildMockV1AttemptRow } from '@boxxy/model/test-utils/build-mock-v1-attempt-row';
import { buildAttemptNoteChange } from '../attempts/build-attempt-note-change.ts';
import type { ClaimStoreCase } from './types.ts';

export const claimStoreAttemptNoteCases: readonly ClaimStoreCase[] = [
  [
    '#listAttemptNotes returns the notes of one attempt, oldest first',
    async (store) => {
      const attempt = buildMockV1AttemptRow().id;
      const other = buildMockV1AttemptRow().id;

      const first: AttemptNoteRow = {
        attempt,
        seq: 1,
        at: brandSchemas.instant.parse(1000),
        text: 'Wrote the parser.',
      };

      const second: AttemptNoteRow = {
        attempt,
        seq: 2,
        at: brandSchemas.instant.parse(2000),
        text: 'Next, the tests.',
      };

      const stranger: AttemptNoteRow = { ...first, attempt: other };

      await store.exclusive(async (tx) => {
        await tx.applyChange(buildAttemptNoteChange(second));
        await tx.applyChange(buildAttemptNoteChange(stranger));
        await tx.applyChange(buildAttemptNoteChange(first));
      });

      const listed = await store.read((tx) => tx.listAttemptNotes(attempt));

      return { received: listed, expected: [first, second] };
    },
  ],
  [
    '#listAttemptNotes returns an empty list for an attempt with no note',
    async (store) => {
      const listed = await store.read((tx) => tx.listAttemptNotes(buildMockV1AttemptRow().id));

      return { received: listed, expected: [] };
    },
  ],
  [
    '#applyChange refuses a second note with the same number on one attempt',
    async (store) => {
      const note: AttemptNoteRow = {
        attempt: buildMockV1AttemptRow().id,
        seq: 1,
        at: brandSchemas.instant.parse(1000),
        text: 'Wrote the parser.',
      };

      await store.exclusive((tx) => tx.applyChange(buildAttemptNoteChange(note)));

      const second = store.exclusive((tx) =>
        tx.applyChange(buildAttemptNoteChange({ ...note, text: 'Another note.' })),
      );

      return {
        received: await second.then(
          () => 'stored',
          () => 'refused',
        ),
        expected: 'refused',
      };
    },
  ],
];
