import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { HttpClient } from '@wringer/http';
import invariant from 'tiny-invariant';
import { z } from 'zod';
import { runCLI } from '../../../cli/run-cli.ts';
import { runRealGit } from '../../run-real-git.ts';
import { postControl } from '../post-control.ts';
import { runBoxxy } from '../run-boxxy.ts';
import type { VerifyContext } from '../verify-context.ts';
import { controlRoutes } from './control-routes.ts';
import { createVerifyHarness } from './create-verify-harness.ts';
import { fileItem } from './file-item.ts';
import { landItem } from './land-item.ts';
import { makeControlHandler } from './make-control-handler.ts';
import { runSession } from './run-session.ts';
import { serveHarness } from './serve-harness.ts';
import {
  costSchema,
  itemListSchema,
  itemShowSchema,
  sessionItemListSchema,
  sessionItemShowSchema,
  statusSchema,
  timesSchema,
} from './types.ts';

// The flows that the verify CLI's actions drive, against the harness in this process. The CLI steps
// run in this process too, on the argv that `bun verify` runs as a process, since a process start
// per step outruns the test's limit.
async function setupTest() {
  const folder = await mkdtemp(join(tmpdir(), 'boxxy-test-verify-'));

  onTestFinished(() => rm(folder, { recursive: true, force: true }));

  const harness = await createVerifyHarness(folder);

  onTestFinished(() => harness[Symbol.asyncDispose]());

  const listeners = await serveHarness(harness);

  const routes = makeControlHandler(harness);

  const sendControlRequest: HttpClient['request'] = async (request) => {
    const method = request.method ?? 'GET';
    const handler = routes[request.path]?.[method === 'POST' ? 'POST' : 'GET'];

    invariant(handler !== undefined, `the control routes serve ${method} ${request.path}`);

    const response = await handler(
      new Request(`http://control.test${request.path}`, {
        method,
        ...(request.json === undefined ? {} : { body: JSON.stringify(request.json) }),
      }),
    );

    const body = await response.text();

    return { status: response.status, headers: {}, body, json: JSON.parse(body) };
  };

  onTestFinished(() => listeners.stop());

  const ctx: VerifyContext = {
    exec: async (argv, options) => {
      const words = argv.slice(1);
      const printed: string[] = [];

      const env = Object.fromEntries(
        words
          .slice(0, 2)
          .map((word) => [word.slice(0, word.indexOf('=')), word.slice(word.indexOf('=') + 1)]),
      );

      const result = await runCLI(
        {
          env,
          readStdin: () => Promise.resolve(options?.stdin ?? ''),
          readFile: (path) => readFile(path, 'utf8'),
          runGit: runRealGit,
          sleep: () => Promise.resolve(),
          now: () => Date.now(),
          writeStdout: (text) => {
            printed.push(text);

            return Promise.resolve();
          },
        },
        words.slice(4),
      );

      return { ...result, stdout: printed.join('') + result.stdout };
    },
    endpoints: { web: listeners.control, boxxy: listeners.boxxy, skills: harness.skillsURL },
    drivers: { http: { request: sendControlRequest } },
  };

  const showItem = () =>
    runBoxxy(ctx, { argv: ['item', 'show', '@current'], schema: itemShowSchema });

  const readItemByTitle = async (title: string) => {
    const listed = await runBoxxy(ctx, { argv: ['item', 'list'], schema: itemListSchema });

    const found = listed.items.find((item) => item.title === title);

    invariant(found !== undefined, `an open item has the title "${title}"`);

    return found.id;
  };

  const showItemTitled = async (title: string) => {
    const id = await readItemByTitle(title);

    return runBoxxy(ctx, { argv: ['item', 'show', id], schema: itemShowSchema });
  };

  // a closed item takes no seat, so a later session has another item of its repo to read
  const fileClosedItem = async (title: string) => {
    const filed = await runBoxxy(ctx, {
      argv: ['item', 'file', '--repo', 'example/app', '--title', title, '--outcome', `${title}.`],
      schema: z.object({ item: z.string() }),
    });

    await runBoxxy(ctx, {
      argv: ['item', 'close', filed.item, '--reason', 'Done before this test.'],
      schema: z.unknown(),
    });

    return filed;
  };

  // as the session of the last attempt
  const readSessionItems = async (text: string) => {
    const listed = await runBoxxy(ctx, {
      argv: ['attempt', 'list-items', '--text', text],
      schema: sessionItemListSchema,
    });

    return Promise.all(
      listed.items.map(async (item) => {
        const shown = await runBoxxy(ctx, {
          argv: ['attempt', 'show-item', item.id],
          schema: sessionItemShowSchema,
        });

        return shown.item;
      }),
    );
  };

  const runPlanLever = async (lever: 'expedite' | 'defer' | 'undefer', title: string) => {
    const item = await readItemByTitle(title);

    const reasonFlags = lever === 'undefer' ? [] : ['--reason', 'The test orders the plan.'];

    await runBoxxy(ctx, { argv: [lever, item, ...reasonFlags], schema: z.unknown() });
  };

  return { ctx, showItem, showItemTitled, fileClosedItem, readSessionItems, runPlanLever };
}

test('it files an item that item show reads back', async () => {
  const ctx = await setupTest();

  await fileItem(ctx.ctx, { title: 'Follow the system theme' });

  const shown = await ctx.showItem();

  expect(shown.item.title).toBe('Follow the system theme');
});

test('it settles a triage attempt as succeeded with the outcome accepted', async () => {
  const ctx = await setupTest();

  await fileItem(ctx.ctx, { title: 'Read the system theme' });

  const session = await runSession(ctx.ctx, { closeOut: 'accepted', minutes: 4 });
  const shown = await ctx.showItem();

  expect({ session, attempts: shown.attempts }).toStrictEqual({
    session: { id: expect.any(String), phase: 'triage', state: 'succeeded', outcome: 'accepted' },
    attempts: [{ phase: 'triage', state: 'succeeded', outcome: 'accepted' }],
  });
});

test('it lets the session of a triage attempt find and read a closed item of its repo', async () => {
  const ctx = await setupTest();
  const closed = await ctx.fileClosedItem('Read the theme from the desktop');

  await fileItem(ctx.ctx, { title: 'Read the system theme' });
  await runSession(ctx.ctx, { closeOut: 'accepted', minutes: 4 });

  const shown = await ctx.readSessionItems('theme from the desktop');

  expect(shown).toStrictEqual([{ id: closed.item, title: 'Read the theme from the desktop' }]);
});

test('it lets the session find each closed item of the title after a second run of the flow', async () => {
  const ctx = await setupTest();

  await ctx.fileClosedItem('Read the theme from the desktop');

  await fileItem(ctx.ctx, { title: 'Read the system theme' });
  await runSession(ctx.ctx, { closeOut: 'accepted', minutes: 4 });

  await ctx.fileClosedItem('Read the theme from the desktop');

  await fileItem(ctx.ctx, { title: 'Read the system theme' });
  await runSession(ctx.ctx, { closeOut: 'accepted', minutes: 4 });

  const shown = await ctx.readSessionItems('theme from the desktop');

  expect(shown.map((item) => item.title)).toStrictEqual([
    'Read the theme from the desktop',
    'Read the theme from the desktop',
  ]);
});

test('it reports 2 requests and 3 USD, a build of 30 minutes and a merge of 20 for a landed item', async () => {
  const ctx = await setupTest();

  await landItem(ctx.ctx, { title: 'Show the theme in the header' });

  const cost = await runBoxxy(ctx.ctx, { argv: ['cost', '@current'], schema: costSchema });
  const times = await runBoxxy(ctx.ctx, { argv: ['times', '@current'], schema: timesSchema });

  expect({
    totals: cost.totals,
    build: times.steps.find((row) => row.step === 'build')?.minutes,
    merge: times.steps.find((row) => row.step === 'merge')?.minutes,
  }).toStrictEqual({ totals: { requests: 2, costUSD: 3 }, build: 30, merge: 20 });
});

test('it runs the flows in any order on one harness', async () => {
  const ctx = await setupTest();

  await landItem(ctx.ctx, { title: 'First landing' });
  await fileItem(ctx.ctx, { title: 'Then a filing' });
  await runSession(ctx.ctx, { closeOut: 'accepted', minutes: 4 });
  await landItem(ctx.ctx, { title: 'Second landing' });

  const cost = await runBoxxy(ctx.ctx, { argv: ['cost', '@current'], schema: costSchema });

  expect(z.number().parse(cost.totals.costUSD)).toBe(3);
});

test('it claims the expedited item and not the deferred one, and claims the deferred one after the undefer', async () => {
  const ctx = await setupTest();

  await fileItem(ctx.ctx, { title: 'Sort the settings by use' });
  await fileItem(ctx.ctx, { title: 'Sort the settings by name', keepPrevious: true });

  await ctx.runPlanLever('expedite', 'Sort the settings by name');
  await ctx.runPlanLever('defer', 'Sort the settings by use');

  await runSession(ctx.ctx, { closeOut: 'accepted', minutes: 4 });

  const expedited = await ctx.showItemTitled('Sort the settings by name');
  const deferred = await ctx.showItemTitled('Sort the settings by use');

  await ctx.runPlanLever('undefer', 'Sort the settings by use');

  await postControl(ctx.ctx, controlRoutes.tick, null);

  const undeferred = await ctx.showItemTitled('Sort the settings by use');

  expect([expedited.attempts, deferred.attempts, undeferred.attempts]).toStrictEqual([
    [{ phase: 'triage', state: 'succeeded', outcome: 'accepted' }],
    [],
    [{ phase: 'triage', state: expect.any(String), outcome: null }],
  ]);
});

test('it closes the item filed beside another when the next file-item runs', async () => {
  const ctx = await setupTest();

  await fileItem(ctx.ctx, { title: 'Sort the settings by use' });
  await fileItem(ctx.ctx, { title: 'Sort the settings by name', keepPrevious: true });
  await fileItem(ctx.ctx, { title: 'Remember the window size' });

  const first = await ctx.showItemTitled('Sort the settings by use');
  const second = await ctx.showItemTitled('Sort the settings by name');
  const third = await ctx.showItem();

  expect([first, second, third].map((shown) => shown.item.derived.state)).toStrictEqual([
    'archived',
    'archived',
    'ready',
  ]);
});

test('it claims nothing while the runner is paused, and claims the item after the resume', async () => {
  const ctx = await setupTest();

  const pause = () => runBoxxy(ctx.ctx, { argv: ['runner', 'pause'], schema: statusSchema });
  const resume = () => runBoxxy(ctx.ctx, { argv: ['runner', 'resume'], schema: statusSchema });

  await pause();
  await fileItem(ctx.ctx, { title: 'Remember the window size' });
  await postControl(ctx.ctx, controlRoutes.tick, null);

  const paused = await ctx.showItem();

  await resume();
  await postControl(ctx.ctx, controlRoutes.tick, null);

  const resumed = await ctx.showItem();

  expect([paused.attempts, resumed.attempts.map((attempt) => attempt.phase)]).toStrictEqual([
    [],
    ['triage'],
  ]);
});

test('it sends one notice to the registered session when an item holds', async () => {
  const ctx = await setupTest();

  await runBoxxy(ctx.ctx, {
    argv: ['notices', 'register', 'workbench.3.owner-notes'],
    schema: z.unknown(),
  });

  await fileItem(ctx.ctx, { title: 'Choose the theme source' });
  await runSession(ctx.ctx, { closeOut: 'needs-owner', minutes: 4 });
  await postControl(ctx.ctx, controlRoutes.tick, null);

  const shown = await ctx.showItem();
  const sent = await postControl(ctx.ctx, controlRoutes.readNotices, null);

  expect({ reason: shown.item.derived.reason, notices: sent.notices }).toStrictEqual({
    reason: 'needs-owner',
    notices: [{ item: shown.item.id, reason: 'needs-owner', session: 'workbench.3.owner-notes' }],
  });
});

test('it sends no notice while no session is registered', async () => {
  const ctx = await setupTest();

  await fileItem(ctx.ctx, { title: 'Choose the theme source' });
  await runSession(ctx.ctx, { closeOut: 'needs-owner', minutes: 4 });
  await postControl(ctx.ctx, controlRoutes.tick, null);

  const sent = await postControl(ctx.ctx, controlRoutes.readNotices, null);

  expect(sent.notices).toStrictEqual([]);
});

test('it lifts the hold of a blocked build and runs a passed review after the retry', async () => {
  const ctx = await setupTest();

  await fileItem(ctx.ctx, { title: 'Pick the theme in the settings' });
  await runSession(ctx.ctx, { closeOut: 'accepted', minutes: 4 });
  await runSession(ctx.ctx, { closeOut: 'designed', minutes: 10 });

  const opened = await postControl(ctx.ctx, controlRoutes.openPullRequest, null);

  await runSession(ctx.ctx, { closeOut: 'blocked', minutes: 12, pullRequest: opened.number });

  const held = await ctx.showItem();

  await runBoxxy(ctx.ctx, {
    argv: ['item', 'retry', '@current', '--phase', 'review'],
    schema: z.unknown(),
  });

  const review = await runSession(ctx.ctx, { closeOut: 'passed', minutes: 8 });
  const shown = await ctx.showItem();

  expect({
    heldReason: held.item.derived.reason,
    review: [review.phase, review.state, review.outcome],
    reasonAfter: shown.item.derived.reason,
  }).toStrictEqual({
    heldReason: 'blocked',
    review: ['review', 'succeeded', 'passed'],
    reasonAfter: 'pull request open',
  });
});
