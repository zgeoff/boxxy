import { expect, test } from 'bun:test';
import { fileItem } from '@boxxy/dispatch';
import type { DispatchStore } from '@boxxy/dispatch';
import type { EvaluatorHost, EvaluatorReply, EvaluatorRequest } from '@boxxy/engine';
import { createSQLiteStore } from '@boxxy/store-sqlite';
import { createTestStoreDatabase } from '@boxxy/store-sqlite/test-utils/create-test-store-database';
import { createVersions } from '@boxxy/versions';
import { buildNoteDeployment } from '@boxxy/versions/test-utils/build-note-deployment';
import { buildSourceBundler } from '@boxxy/versions/test-utils/build-source-bundler';
import { buildSourceFiles } from '@boxxy/versions/test-utils/build-source-files';
import { createInProcessHost } from '@boxxy/versions/test-utils/create-in-process-host';
import { createFakeClock } from '@zgeoff/testing/clock';
import invariant from 'tiny-invariant';
import { createLiveVersion } from '../versions/create-live-version.ts';
import { createDeliverer } from './create-deliverer.ts';

async function setupTest() {
  // the source text of each `file` the tests give a source
  const sources = {
    // files one note under the payload's brief
    fileNote:
      '(fired) => [{ key: "note/" + fired.payload.brief, type: "note", title: "A note", fields: { brief: fired.payload.brief } }]',

    // files that note only while no item the source filed is open
    fileOnceWhileLive:
      '(fired) => fired.live.length > 0 ? [] : [{ key: "note/" + fired.payload.brief, type: "note", title: "A note", fields: { brief: fired.payload.brief } }]',
    fileThrowing: '() => { throw new Error("the press broke"); }',
  };

  const sqlite = await createTestStoreDatabase();

  const inner = createSQLiteStore(sqlite);
  const clock = createFakeClock({ startMs: Date.parse('2026-12-19T10:00:00.000Z') });
  const live = createLiveVersion();
  const logs: string[] = [];
  const inProcessHost = createInProcessHost();

  // the answer each fire request gets instead of the evaluator's, one per request; none: the
  // evaluator answers
  const fireAnswers: ('timed-out' | 'lost')[] = [];
  const fireRequests: EvaluatorRequest[] = [];

  // work that runs once, before the next route request reaches the evaluator
  let beforeRoute: (() => Promise<void>) | null = null;

  const host: EvaluatorHost = {
    start: (load) => {
      const process = inProcessHost.start(load);

      return {
        stop: process.stop,
        request: (request) => {
          if (request.kind === 'route' && beforeRoute !== null) {
            const work = beforeRoute;

            beforeRoute = null;

            return work().then(() => process.request(request));
          }

          if (request.kind !== 'fire') {
            return process.request(request);
          }

          fireRequests.push(request);

          const answer = fireAnswers.shift();

          if (answer === undefined) {
            return process.request(request);
          }

          const reply: EvaluatorReply =
            answer === 'timed-out'
              ? { kind: 'timed-out', limitMs: 100 }
              : { kind: 'load-failed', message: 'the evaluator exited with code 1' };

          return Promise.resolve(reply);
        },
      };
    },
  };

  const versions = createVersions({
    bundler: buildSourceBundler(),
    host,
    installed: {
      workers: ['writer'],
      functions: [],
      processes: [],
      reporters: [],
      events: ['note-reported'],
    },
    judges: [],
    acceptsDrafts: true,
    writeLive: () => Promise.resolve(),
  });

  // true: each transaction fails
  let isStoreFailing = false;

  const store: DispatchStore = {
    withTransaction: (work) =>
      isStoreFailing ? Promise.reject(new Error('the store is gone')) : inner.withTransaction(work),
  };

  const deliverer = createDeliverer({
    store,
    evaluator: versions,
    live,
    clock,
    log: (line) => {
      logs.push(line);
    },
  });

  const putLive = async (declared: readonly { name: string; file: string }[]) => {
    const put = await versions.put({
      commit: '4be1c0de',
      files: buildSourceFiles({
        'deployment.js': buildNoteDeployment({ sources: declared }),
        'prompts/draft.md': 'Draft the note.',
      }),
    });

    invariant(put.ok, 'the put was refused');

    live.set(put.value);

    return put.value;
  };

  return {
    sources,
    deliverer,
    versions,
    clock,
    logs,
    fireAnswers,
    fireRequests,
    beforeRoute: (work: () => Promise<void>) => {
      beforeRoute = work;
    },
    putLive,
    deliver: (payload: unknown, event = 'note-reported') => deliverer.deliver(event, payload),
    failStore: () => {
      isStoreFailing = true;
    },
    readItems: () => inner.withTransaction((transaction) => transaction.readItems({})),
    readFacts: () =>
      inner.withTransaction((transaction) =>
        transaction.readFacts({ after: 0, through: null, limit: 100 }),
      ),
    filePerson: async (version: string, key: string) => {
      await fileItem({
        store: inner,
        evaluator: versions,
        item: { key, type: 'note', title: 'A note', body: null, fields: { brief: 'Hi' } },
        version: { kind: 'live' },
        live: version,
        filedBy: { by: 'person', who: 'tester' },
        try: null,
        now: 1000,
      });
    },
  };
}

test('it files the items of a source and answers with their keys', async () => {
  const ctx = await setupTest();
  const version = await ctx.putLive([{ name: 'note-source', file: ctx.sources.fileNote }]);
  const answer = await ctx.deliver({ brief: 'Hi' });
  const items = await ctx.readItems();
  const facts = await ctx.readFacts();

  expect(answer).toStrictEqual({ kind: 'filed', items: ['note/Hi'] });

  expect(items).toStrictEqual([
    {
      key: 'note/Hi',
      type: 'note',
      title: 'A note',
      body: null,
      fields: { brief: 'Hi' },
      version: { kind: 'live' },
      flow: 'write',
      filedBy: { by: 'source', source: 'note-source' },
      try: null,
      filedAt: Date.parse('2026-12-19T10:00:00.000Z'),
      copy: null,
      ended: null,
    },
  ]);

  expect(facts).toStrictEqual([
    {
      sequence: 1,
      type: 'item.filed',
      item: 'note/Hi',
      at: '2026-12-19T10:00:00.000Z',
      version: version.hash,
      try: false,
      itemType: 'note',
      flow: 'write',
      filedBy: { by: 'source', source: 'note-source' },
      runsOn: 'live',
      copyOf: null,
    },
  ]);
});

test('it gives a source the time of the delivery as ISO 8601 and its open items as live keys', async () => {
  const ctx = await setupTest();

  await ctx.putLive([
    {
      name: 'note-source',
      file: '(fired) => [{ key: "note/" + fired.payload.brief, type: "note", title: fired.at + " " + fired.live.join(","), fields: { brief: fired.payload.brief } }]',
    },
  ]);

  await ctx.deliver({ brief: 'one' });

  ctx.clock.advance(5000);

  await ctx.deliver({ brief: 'two' });

  const items = await ctx.readItems();

  expect(items.map((item) => item.title)).toStrictEqual([
    '2026-12-19T10:00:00.000Z ',
    '2026-12-19T10:00:05.000Z note/one',
  ]);
});

test('it files nothing for a payload that an earlier delivery filed', async () => {
  const ctx = await setupTest();

  await ctx.putLive([{ name: 'note-source', file: ctx.sources.fileNote }]);
  await ctx.deliver({ brief: 'Hi' });

  const answer = await ctx.deliver({ brief: 'Hi' });
  const items = await ctx.readItems();

  expect({ answer, items: items.map((item) => item.key) }).toStrictEqual({
    answer: { kind: 'filed', items: [] },
    items: ['note/Hi'],
  });
});

test('it files nothing under a key that a person filed', async () => {
  const ctx = await setupTest();
  const version = await ctx.putLive([{ name: 'note-source', file: ctx.sources.fileNote }]);

  await ctx.filePerson(version.hash, 'note/Hi');

  const answer = await ctx.deliver({ brief: 'Hi' });
  const items = await ctx.readItems();

  expect({ answer, filedBy: items.map((item) => item.filedBy) }).toStrictEqual({
    answer: { kind: 'filed', items: [] },
    filedBy: [{ by: 'person', who: 'tester' }],
  });
});

test('it lets a source skip an event while an item it filed is open', async () => {
  const ctx = await setupTest();

  await ctx.putLive([{ name: 'note-source', file: ctx.sources.fileOnceWhileLive }]);
  await ctx.deliver({ brief: 'first' });

  const answer = await ctx.deliver({ brief: 'second' });

  expect(answer).toStrictEqual({ kind: 'filed', items: [] });
});

test('it leaves out of live the open items that a person filed', async () => {
  const ctx = await setupTest();
  const version = await ctx.putLive([{ name: 'note-source', file: ctx.sources.fileOnceWhileLive }]);

  await ctx.filePerson(version.hash, 'note/by-hand');

  const answer = await ctx.deliver({ brief: 'Hi' });

  expect(answer).toStrictEqual({ kind: 'filed', items: ['note/Hi'] });
});

test('it files a source filing whose fields hold a key the item type drops, and keeps the key', async () => {
  const ctx = await setupTest();

  await ctx.putLive([
    {
      name: 'note-source',
      file: '() => [{ key: "note/a", type: "note", title: "A", fields: { brief: "a", owner: "ops" } }]',
    },
  ]);

  const answer = await ctx.deliver({ brief: 'Hi' });
  const items = await ctx.readItems();

  expect({ answer, fields: items.map((item) => item.fields) }).toStrictEqual({
    answer: { kind: 'filed', items: ['note/a'] },
    fields: [{ brief: 'a', owner: 'ops' }],
  });
});

test('it runs each source on an event in the order the deployment lists them', async () => {
  const ctx = await setupTest();

  await ctx.putLive([
    { name: 'first-source', file: ctx.sources.fileNote },
    {
      name: 'second-source',
      file: '(fired) => [{ key: "copy/" + fired.payload.brief, type: "note", title: "A copy", fields: { brief: "copy" } }]',
    },
  ]);

  const answer = await ctx.deliver({ brief: 'Hi' });
  const items = await ctx.readItems();

  expect({
    answer,
    filedBy: Object.fromEntries(items.map((item) => [item.key, item.filedBy])),
  }).toStrictEqual({
    answer: { kind: 'filed', items: ['note/Hi', 'copy/Hi'] },
    filedBy: {
      'note/Hi': { by: 'source', source: 'first-source' },
      'copy/Hi': { by: 'source', source: 'second-source' },
    },
  });
});

test('it runs every source on an event when one fails, and answers refused with the reason', async () => {
  const ctx = await setupTest();

  await ctx.putLive([
    { name: 'broken-source', file: ctx.sources.fileThrowing },
    { name: 'note-source', file: ctx.sources.fileNote },
  ]);

  const answer = await ctx.deliver({ brief: 'Hi' });
  const items = await ctx.readItems();

  expect({ answer, keys: items.map((item) => item.key) }).toStrictEqual({
    answer: {
      kind: 'refused',
      reason: 'the source broken-source runs and fails: the press broke',
    },
    keys: ['note/Hi'],
  });
});

test('it logs the event, the source and the reason of a source that failed, and leaves out the payload', async () => {
  const ctx = await setupTest();

  await ctx.putLive([{ name: 'broken-source', file: ctx.sources.fileThrowing }]);
  await ctx.deliver({ brief: 'a-secret-token' });

  expect(ctx.logs).toStrictEqual([
    'event note-reported: the source broken-source runs and fails: the press broke',
  ]);
});

test('it answers filed with no items for an event that no source waits on', async () => {
  const ctx = await setupTest();

  await ctx.putLive([{ name: 'note-source', file: ctx.sources.fileNote }]);

  const answer = await ctx.deliver({ brief: 'Hi' }, 'other-event');

  expect(answer).toStrictEqual({
    kind: 'filed',
    items: [],
  });
});

test('it answers retry before the server has a live version', async () => {
  const ctx = await setupTest();
  const answer = await ctx.deliver({ brief: 'Hi' });

  expect(answer).toStrictEqual({
    kind: 'retry',
    reason: 'the server has no live version yet',
  });
});

test('it answers refused for a payload that fails the schema of the event, naming the source', async () => {
  const ctx = await setupTest();

  await ctx.putLive([{ name: 'note-source', file: ctx.sources.fileNote }]);

  const answer = await ctx.deliver({ brief: 3 });

  expect(answer).toStrictEqual({
    kind: 'refused',
    reason:
      'the source note-source refuses the payload: brief: Invalid input: expected string, received number',
  });
});

test('it answers refused for a filing that names an unknown item type, and files none of the batch', async () => {
  const ctx = await setupTest();

  await ctx.putLive([
    {
      name: 'note-source',
      file: '() => [{ key: "note/a", type: "note", title: "A", fields: { brief: "a" } }, { key: "memo/b", type: "memo", title: "B", fields: {} }]',
    },
  ]);

  const answer = await ctx.deliver({ brief: 'Hi' });
  const items = await ctx.readItems();

  expect({ answer, items }).toStrictEqual({
    answer: {
      kind: 'refused',
      reason: 'the source note-source files memo/b and fails: the version has no item type memo',
    },
    items: [],
  });
});

test('it files none of a batch when the fields of one filing are refused', async () => {
  const ctx = await setupTest();

  await ctx.putLive([
    {
      name: 'note-source',
      file: '() => [{ key: "note/a", type: "note", title: "A", fields: { brief: "a" } }, { key: "note/b", type: "note", title: "B", fields: { brief: 3 } }]',
    },
  ]);

  const answer = await ctx.deliver({ brief: 'Hi' });
  const items = await ctx.readItems();

  expect({ kind: answer.kind, items }).toStrictEqual({ kind: 'refused', items: [] });
});

test('it files each filing of a batch once, when the source repeats a key', async () => {
  const ctx = await setupTest();

  await ctx.putLive([
    {
      name: 'note-source',
      file: '() => [{ key: "note/a", type: "note", title: "A", fields: { brief: "a" } }, { key: "note/a", type: "note", title: "A", fields: { brief: "a" } }]',
    },
  ]);

  const answer = await ctx.deliver({ brief: 'Hi' });

  expect(answer).toStrictEqual({ kind: 'filed', items: ['note/a'] });
});

test('it sends a fire that timed out again, and answers filed once it passes', async () => {
  const ctx = await setupTest();

  await ctx.putLive([{ name: 'note-source', file: ctx.sources.fileNote }]);

  ctx.fireAnswers.push('timed-out');

  const answer = await ctx.deliver({ brief: 'Hi' });

  expect(answer).toStrictEqual({ kind: 'filed', items: ['note/Hi'] });
  expect(ctx.fireRequests).toHaveLength(2);
});

test('it answers retry for a source that times out on every send', async () => {
  const ctx = await setupTest();

  await ctx.putLive([{ name: 'note-source', file: ctx.sources.fileNote }]);

  ctx.fireAnswers.push('timed-out', 'timed-out', 'timed-out');

  const answer = await ctx.deliver({ brief: 'Hi' });
  const items = await ctx.readItems();

  expect({ answer, items }).toStrictEqual({
    answer: {
      kind: 'retry',
      reason: 'the source note-source runs and fails: the source passed the 100 ms limit',
    },
    items: [],
  });
});

test('it answers retry when the evaluator is lost, and files nothing', async () => {
  const ctx = await setupTest();

  await ctx.putLive([{ name: 'note-source', file: ctx.sources.fileNote }]);

  ctx.fireAnswers.push('lost');

  const answer = await ctx.deliver({ brief: 'Hi' });
  const items = await ctx.readItems();

  expect({ answer, items }).toStrictEqual({
    answer: {
      kind: 'retry',
      reason:
        'the source note-source runs and fails: the evaluator was lost: the evaluator exited with code 1',
    },
    items: [],
  });
});

test('it answers retry before refused when one source needs a resend and another refuses', async () => {
  const ctx = await setupTest();

  await ctx.putLive([
    { name: 'broken-source', file: ctx.sources.fileThrowing },
    { name: 'note-source', file: ctx.sources.fileNote },
  ]);

  // the broken source runs first and takes the lost answer, which makes it retry
  ctx.fireAnswers.push('lost');

  const answer = await ctx.deliver({ brief: 'Hi' });

  expect(answer).toMatchObject({ kind: 'retry' });
});

test('it answers retry when the store fails, and never rejects', async () => {
  const ctx = await setupTest();

  await ctx.putLive([{ name: 'note-source', file: ctx.sources.fileNote }]);

  ctx.failStore();

  const answer = await ctx.deliver({ brief: 'Hi' });

  expect(answer).toStrictEqual({
    kind: 'retry',
    reason: 'the source note-source failed: the store is gone',
  });
});

test('it answers retry once it is closed, and finishes the delivery in hand first', async () => {
  const ctx = await setupTest();

  await ctx.putLive([{ name: 'note-source', file: ctx.sources.fileNote }]);

  const inHand = ctx.deliver({ brief: 'Hi' });
  const closing = ctx.deliverer.close();

  const after = await ctx.deliver({ brief: 'Later' });

  await closing;

  expect({ inHand: await inHand, after }).toStrictEqual({
    inHand: { kind: 'filed', items: ['note/Hi'] },
    after: { kind: 'retry', reason: 'the server is stopping' },
  });
});

test('it runs one delivery at a time, so the second sees what the first filed', async () => {
  const ctx = await setupTest();

  await ctx.putLive([{ name: 'note-source', file: ctx.sources.fileOnceWhileLive }]);

  const answers = await Promise.all([ctx.deliver({ brief: 'one' }), ctx.deliver({ brief: 'two' })]);

  expect(answers).toStrictEqual([
    { kind: 'filed', items: ['note/one'] },
    { kind: 'filed', items: [] },
  ]);
});

test('it answers refused for a payload that cannot be cloned, and sends the evaluator nothing', async () => {
  const ctx = await setupTest();

  await ctx.putLive([{ name: 'note-source', file: ctx.sources.fileNote }]);

  const answer = await ctx.deliver({ brief: 'Hi', send: () => 1 });

  expect({ answer, requests: ctx.fireRequests.length }).toStrictEqual({
    answer: {
      kind: 'refused',
      reason: 'the payload holds a value that cannot be sent to the evaluator',
    },
    requests: 0,
  });
});

test('it files nothing under a key that a person files while the filings are routed', async () => {
  const ctx = await setupTest();
  const version = await ctx.putLive([{ name: 'note-source', file: ctx.sources.fileNote }]);

  ctx.beforeRoute(() => ctx.filePerson(version.hash, 'note/Hi'));

  const answer = await ctx.deliver({ brief: 'Hi' });
  const items = await ctx.readItems();

  expect({ answer, filedBy: items.map((item) => item.filedBy) }).toStrictEqual({
    answer: { kind: 'filed', items: [] },
    filedBy: [{ by: 'person', who: 'tester' }],
  });
});
