import { brandSchemas } from '@boxxy/model';
import { buildMockAttemptTranscriptRow } from '@boxxy/model/test-utils/build-mock-attempt-transcript-row';
import { buildMockItemRules } from '@boxxy/model/test-utils/build-mock-item-rules';
import { buildMockV1AttemptRow } from '@boxxy/model/test-utils/build-mock-v1-attempt-row';
import { buildMockV1ItemRow } from '@boxxy/model/test-utils/build-mock-v1-item-row';
import { buildTranscriptChange } from '../sessions/build-transcript-change.ts';
import { buildMockClaimChange } from './build-mock-claim-change.ts';
import { buildMockFileItemChange } from './build-mock-file-item-change.ts';
import { buildMockSettleChange } from './build-mock-settle-change.ts';
import type { ClaimStoreCase } from './types.ts';

export const claimStoreTranscriptCases: readonly ClaimStoreCase[] = [
  [
    '#readAttemptTranscript returns the row that cleanup stored for the attempt',
    async (store) => {
      const row = buildMockAttemptTranscriptRow({ bytes: 512, rows: 7 });

      await store.exclusive((tx) =>
        tx.applyChange(buildTranscriptChange([row], brandSchemas.instant.parse(5000))),
      );

      const read = await store.read((tx) => tx.readAttemptTranscript(row.attempt));

      return { received: read, expected: row };
    },
  ],
  [
    '#readAttemptTranscript returns null for an attempt that has no row',
    async (store) => {
      const read = await store.read((tx) => tx.readAttemptTranscript(buildMockV1AttemptRow().id));

      return { received: read, expected: null };
    },
  ],
  [
    '#readAttemptTranscript returns a missing row with its error and no file',
    async (store) => {
      const row = buildMockAttemptTranscriptRow({
        state: 'missing',
        path: null,
        bytes: null,
        rows: null,
        savedAt: null,
        error: 'atc lists no such session',
      });

      await store.exclusive((tx) =>
        tx.applyChange(buildTranscriptChange([row], brandSchemas.instant.parse(5000))),
      );

      const read = await store.read((tx) => tx.readAttemptTranscript(row.attempt));

      return { received: read, expected: row };
    },
  ],
  [
    '#applyChange refuses a second transcript row for one attempt',
    async (store) => {
      const row = buildMockAttemptTranscriptRow();
      const at = brandSchemas.instant.parse(5000);

      await store.exclusive((tx) => tx.applyChange(buildTranscriptChange([row], at)));

      const second = store.exclusive((tx) =>
        tx.applyChange(buildTranscriptChange([{ ...row, rows: 3 }], at)),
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
  [
    '#listSessionAttempts returns every attempt of the session oldest first',
    async (store) => {
      const item = buildMockV1ItemRow();
      const session = brandSchemas.atcSessionId.parse('atc-kept');

      const first = buildMockV1AttemptRow({
        item: item.id,
        state: 'running',
        atcSession: session,
        claimedAt: brandSchemas.instant.parse(1000),
      });

      const second = buildMockV1AttemptRow({
        item: item.id,
        state: 'running',
        number: 2,
        leaseGen: 2,
        atcSession: session,
        claimedAt: brandSchemas.instant.parse(4000),
      });

      const other = buildMockV1AttemptRow({ atcSession: brandSchemas.atcSessionId.parse('atc-9') });

      await store.exclusive(async (tx) => {
        await tx.applyChange(buildMockFileItemChange(item));
        await tx.applyChange(buildMockFileItemChange(buildMockV1ItemRow({ id: other.item })));
        await tx.applyChange(buildMockClaimChange(first));
        await tx.applyChange(buildMockSettleChange({ attempt: first, state: 'succeeded' }));
        await tx.applyChange(buildMockClaimChange(second));
        await tx.applyChange(buildMockClaimChange(other));
      });

      const listed = await store.read((tx) => tx.listSessionAttempts(session));

      return { received: listed.map((attempt) => attempt.id), expected: [first.id, second.id] };
    },
  ],
  [
    '#readItemDetail returns the transcript row of each attempt that has one',
    async (store) => {
      const item = buildMockV1ItemRow();
      const attempt = buildMockV1AttemptRow({ item: item.id, state: 'running' });
      const row = buildMockAttemptTranscriptRow({ attempt: attempt.id });
      const stranger = buildMockAttemptTranscriptRow();

      await store.exclusive(async (tx) => {
        await tx.applyChange(buildMockFileItemChange(item));
        await tx.applyChange(buildMockClaimChange(attempt));
        await tx.applyChange(buildMockSettleChange({ attempt, state: 'succeeded' }));

        await tx.applyChange(
          buildTranscriptChange([row, stranger], brandSchemas.instant.parse(5000)),
        );
      });

      const detail = await store.read((tx) =>
        tx.readItemDetail(item.id, brandSchemas.instant.parse(5000), buildMockItemRules()),
      );

      return { received: detail?.transcripts, expected: [row] };
    },
  ],
];
