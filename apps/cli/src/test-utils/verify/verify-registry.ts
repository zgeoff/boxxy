import { join } from 'node:path';
import { WringerError, createHostUploader, createWringer, local } from '@wringer/core';
import type { DriveContext, Wringer } from '@wringer/core';
import { http } from '@wringer/http';
import type { HttpClient } from '@wringer/http';
import { mcp } from '@wringer/mcp';
import { z } from 'zod';
import { buildMCPServers } from './build-mcp-servers.ts';
import { localMCPClient, mcpDoorMetadataPath, prodMCPClient, prodOriginEnv } from './constants.ts';
import { createLocalMCPClient } from './create-local-mcp-client.ts';
import { checkMCPDoor } from './doctor/check-mcp-door.ts';
import { checkMCPSignIn } from './doctor/check-mcp-sign-in.ts';
import { controlRoutes } from './harness/control-routes.ts';
import { fileItem } from './harness/file-item.ts';
import { landItem } from './harness/land-item.ts';
import { runSessionStart } from './harness/run-session-start.ts';
import { runSession } from './harness/run-session.ts';
import { closeOutPresetSchema } from './harness/types.ts';
import { postControl } from './post-control.ts';
import { runBoxxy } from './run-boxxy.ts';

const cliWordsSchema = z.array(z.string()).min(1);

// The registry's name is not `boxxy`: gunshi reads a command group named like the program as the
// program itself, so `boxxy item` would lose its flags.
export const verifyRegistry: Wringer = createWringer({ name: 'boxxy-verify' })
  .use(http({}))
  .use(mcp({}))
  .target('local', {
    mode: 'launch',
    access: 'read-write',
    evidence: 'upload',
    host: local(),
    launch: (ctx) => ({
      command: ['bun', join(import.meta.dir, 'harness', 'main.ts')],

      // the SQLite store, the skills repo, the door's auth database and each session's workspace go
      // under the run folder, so each `up` starts from nothing. The harness gets only the digest of
      // the run's service client.
      env: {
        BOXXY_VERIFY_DIR: ctx.runDirectory,
        BOXXY_VERIFY_MCP_DIGEST: createLocalMCPClient(),
      },
      ready: (line) =>
        line['event'] === 'listening'
          ? {
              web: String(line['control']),
              boxxy: String(line['boxxy']),
              skills: String(line['skills']),
              mcp: String(line['mcp']),
            }
          : null,
    }),

    drivers: {
      // `web` is the http driver's endpoint: the harness's control routes
      http: () => ({ healthPath: '/control/health' }),
      mcp: (ctx) => buildMCPServers(z.url().parse(ctx.endpoints['mcp']), localMCPClient),
    },
  })
  .target('prod', {
    mode: 'attach',
    access: 'read-only',
    evidence: 'local',
    refusalHint:
      'prod is the deployed boxxy, and it is read-only. Leave the write undone, skip `done` for this feature, and report the write you needed.',
    host: local(),
    endpoints: readProdEndpoints,
    drivers: {
      // the door serves no page of its own, so the reachable check reads its resource metadata
      http: () => ({ endpoint: 'mcp', healthPath: mcpDoorMetadataPath }),
      mcp: (ctx) => buildMCPServers(z.url().parse(ctx.endpoints['mcp']), prodMCPClient),
    },
  })

  // `bun verify publish` reads the host's URL and token from these variables when it uploads
  .hook('upload', createHostUploader({ urlEnv: 'CLOUD_FILES_URL', tokenEnv: 'CLOUD_FILES_TOKEN' }))

  // Writes that only the harness can make: time, the worker's session, the forge and pepys. Each
  // step that the owner or a session takes inside one runs the real `boxxy` CLI as a process.
  .action({
    name: 'file-item',
    summary:
      'File an item on example/app with `boxxy item file`; it becomes the current item, and the current item before it closes',
    effect: 'write',
    targets: ['local'],
    input: z.strictObject({ title: z.string().min(1) }),
    data: z.strictObject({ item: z.string() }),
    run: (input, ctx) => fileItem(ctx, input),
  })
  .action({
    name: 'file-item-beside',
    summary:
      'File an item on example/app with `boxxy item file`; it becomes the current item, and the current item before it stays open',
    effect: 'write',
    targets: ['local'],
    input: z.strictObject({ title: z.string().min(1) }),
    data: z.strictObject({ item: z.string() }),
    run: (input, ctx) => fileItem(ctx, { ...input, keepPrevious: true }),
  })
  .action({
    name: 'run-session',
    summary:
      "Run one attempt of the current item: a tick claims it, the session's hook binds it, the session closes out with the preset, its turn ends, and two ticks settle it",
    effect: 'write',
    targets: ['local'],
    input: z.strictObject({
      closeOut: closeOutPresetSchema,

      // the session's work time on the harness clock
      minutes: z.number().int().positive(),

      // `opened`: a `built`, `built-checked` or `blocked` close-out links the pull request of `open-pull-request`
      pullRequest: z.enum(['opened']).optional(),

      // the head commit that a `passed` review covers
      head: z.string().min(1).optional(),
    }),
    data: z.strictObject({
      id: z.string(),
      phase: z.string(),
      state: z.string(),
      outcome: z.string().nullable(),
    }),
    timeoutMs: 30_000,
    run: async (input, ctx) => {
      const opened =
        input.pullRequest === undefined
          ? null
          : await postControl(ctx, controlRoutes.readOpenedPullRequest, null);

      return runSession(ctx, {
        closeOut: input.closeOut,
        minutes: input.minutes,
        pullRequest: opened?.number ?? null,
        head: input.head ?? null,
      });
    },
  })
  .action({
    name: 'start-session',
    summary:
      "Start one attempt of the current item and leave it running: a tick claims it, and the session's hook binds it; `boxxy run` then runs each `attempt` and `hook` command as that session",
    effect: 'write',
    targets: ['local'],
    input: z.strictObject({}),
    data: z.strictObject({ attempt: z.string(), phase: z.string() }),
    run: (_input, ctx) => runSessionStart(ctx),
  })
  .action({
    name: 'end-session',
    summary:
      'End the turn of the session that start-session started, by the ID of its attempt, and run two ticks that settle the attempt',
    effect: 'write',
    targets: ['local'],
    input: z.strictObject({ attempt: z.string().min(1) }),
    data: controlRoutes.endTurn.response,
    run: (input, ctx) => postControl(ctx, controlRoutes.endTurn, { attempt: input.attempt }),
  })
  .action({
    name: 'open-pull-request',
    summary: 'Open the next pull request on the fake forge, which a later run-session can link',
    effect: 'write',
    targets: ['local'],
    input: z.strictObject({}),
    data: z.strictObject({ pullRequest: z.number() }),
    run: async (_input, ctx) => {
      const opened = await postControl(ctx, controlRoutes.openPullRequest, null);

      return { pullRequest: opened.number };
    },
  })
  .action({
    name: 'seed-checks',
    summary:
      'Give the opened pull request a head where the check `pr / checks` and the verify gate passed, with a verify report that lists the feature file-item',
    effect: 'write',
    targets: ['local'],
    input: z.strictObject({}),
    data: z.strictObject({ head: z.string() }),
    run: (_input, ctx) => postControl(ctx, controlRoutes.seedChecks, null),
  })
  .action({
    name: 'push-commit',
    summary:
      'Push one commit to the opened pull request, with its checks green, as a build that answers the findings does',
    effect: 'write',
    targets: ['local'],
    input: z.strictObject({}),
    data: z.strictObject({ head: z.string() }),
    run: (_input, ctx) => postControl(ctx, controlRoutes.pushCommit, null),
  })
  .action({
    name: 'land-item',
    summary:
      'File an item and take it through triage, design, a build that opens a pull request, a passed review and the merge, with one model request in the build and one in the review',
    effect: 'write',
    targets: ['local'],
    input: z.strictObject({ title: z.string().min(1) }),
    data: z.strictObject({ item: z.string(), pullRequest: z.number() }),
    timeoutMs: 60_000,
    run: (input, ctx) => landItem(ctx, input),
  })
  .action({
    name: 'hold-at-signoff',
    summary:
      'File an item whose pull request edits a path that a sign-off rule matches, and take it through a passed review and a merge attempt that holds it for the owner; it becomes the current item, under rules that ask for a sign-off',
    effect: 'write',
    targets: ['local'],
    input: z.strictObject({}),
    data: z.strictObject({ item: z.string(), head: z.string(), pullRequest: z.number() }),
    timeoutMs: 30_000,
    run: (_input, ctx) => postControl(ctx, controlRoutes.holdAtSignoff, null),
  })
  .action({
    name: 'tick',
    summary:
      'Run one runner tick at the harness clock, with no session; with --minutes, move the clock first',
    effect: 'write',
    targets: ['local'],
    input: z.strictObject({ minutes: z.number().int().positive().optional() }),
    data: z.null(),
    run: async (input, ctx) => {
      if (input.minutes !== undefined) {
        await postControl(ctx, controlRoutes.advanceClock, { minutes: input.minutes });
      }

      await postControl(ctx, controlRoutes.tick, null);

      return null;
    },
  })

  // The real CLI, for every step the owner or a session takes, and the two reads of harness state
  // that the CLI can't make.
  .command({
    path: ['boxxy', 'run'],
    summary:
      'Run the real `boxxy` CLI with the words after `--`, as the owner, or as the session of the last run-session for an `attempt` or `hook` command; `@current` stands for the current item, and --stdin gives the text a command reads',
    effect: 'write',
    positionals: ['words'],
    args: z.strictObject({ words: cliWordsSchema, stdin: z.string().optional() }),
    data: z.unknown(),
    run: (args, ctx) =>
      runBoxxy(ctx, {
        argv: args.words,
        ...(args.stdin === undefined ? {} : { stdin: args.stdin }),
        schema: z.unknown(),
      }),
  })
  .command({
    path: ['boxxy', 'current'],
    summary: 'Show the ID of the current item, which `@current` stands for',
    effect: 'read',
    args: z.strictObject({}),
    data: controlRoutes.readCurrent.response,
    run: (_args, ctx) => postControl(ctx, controlRoutes.readCurrent, null),
  })
  .command({
    path: ['boxxy', 'notices'],
    summary:
      "Show each hold notice that the harness's notifier took in this run, oldest first: the item, the reason and the session it went to",
    effect: 'read',
    args: z.strictObject({}),
    data: controlRoutes.readNotices.response,
    run: (_args, ctx) => postControl(ctx, controlRoutes.readNotices, null),
  })

  // the doctor: the harness sends a status call through the broker route, the store answers, and
  // pepys under test answers a query. A check runs no process, so it cannot run the CLI. `prod` has
  // no harness.
  .check({
    name: 'boxxy',
    input: z.strictObject({}),
    data: z.null(),
    timeoutMs: 10_000,
    targets: ['local'],
    run: async (_input, ctx) => {
      await postControl(ctx, controlRoutes.health, null);

      return null;
    },
  })

  // the public door answers /mcp, and the target's service client signs in and lists the tools
  .check({
    name: 'mcp-door',
    input: z.strictObject({}),
    data: z.strictObject({ resource: z.string() }),
    timeoutMs: 10_000,

    // on `local` the http driver reaches the harness's control routes, and `mcp-sign-in` proves the
    // harness's door
    targets: ['prod'],
    run: (_input, ctx) => checkProdDoor(ctx),
  })
  .check({
    name: 'mcp-sign-in',
    input: z.strictObject({}),
    data: z.strictObject({ server: z.string(), tools: z.number().int() }),
    timeoutMs: 20_000,
    run: (_input, ctx) => checkMCPSignIn(ctx.drivers.mcp),
  })
  .feature(
    {
      name: 'file-item',
      summary: 'The owner files an item, then reads, edits, notes and closes it',
      area: 'Items',
    },
    {
      name: 'item-relations',
      summary: 'A relation between two items keeps the blocked one from starting',
      area: 'Items',
    },
    {
      name: 'claim-settle',
      summary: 'The runner claims a ready item, a session closes out, and the attempt settles',
      area: 'Dispatch',
    },
    {
      name: 'session-commands',
      summary:
        'A session reads its attempt and the items of its repo, and records notes and evidence',
      area: 'Dispatch',
    },
    {
      name: 'plan-ordering',
      summary: 'Expedite and defer set which item the runner claims',
      area: 'Dispatch',
    },
    {
      name: 'runner-pause',
      summary: 'A paused runner claims nothing',
      area: 'Dispatch',
    },
    {
      name: 'rules-dry-run',
      summary: 'The owner sees where each open item would stand under a rules file',
      area: 'Dispatch',
    },
    {
      name: 'held-items',
      summary: 'An item filed as held waits until the owner releases it',
      area: 'Holds',
    },
    {
      name: 'hold-recovery',
      summary: 'A close-out that needs the owner holds the item, and a retry lifts the hold',
      area: 'Holds',
    },
    {
      name: 'hold-notice',
      summary: 'A held item sends one notice to the notice session',
      area: 'Holds',
    },
    {
      name: 'merge',
      summary: 'A reviewed pull request merges, and the item reads done',
      area: 'Merge',
    },
    {
      name: 'owner-signoff',
      summary: 'The owner signs off a pull request that edits a matched path, before it merges',
      area: 'Merge',
    },
    {
      name: 'report-cost',
      summary: 'A merged item reports its cost and stage times',
      area: 'Reports',
    },
    {
      name: 'owner-mcp',
      summary:
        "An agent signs in to the public door as a service client, and calls the owner's tools",
      area: 'Public door',
    },
  )
  .build();

// The supervisor reads the origin when `attach` starts the run, from the environment it took over.
function readProdEndpoints(): { mcp: string } {
  const origin = z.url().safeParse(process.env[prodOriginEnv]);

  if (!origin.success) {
    throw new WringerError('environment', {
      message: `prod needs the deployed door's origin in ${prodOriginEnv}`,
      hint: 'Set it on the `attach` line, as the owner-mcp feature file shows.',
    });
  }

  return { mcp: origin.data };
}

type DoorCheckContext = Pick<DriveContext, 'endpoints'> & {
  readonly drivers: { readonly http: Pick<HttpClient, 'request'> };
};

function checkProdDoor(ctx: DoorCheckContext) {
  return checkMCPDoor(ctx.drivers.http, z.url().parse(ctx.endpoints['mcp']));
}
