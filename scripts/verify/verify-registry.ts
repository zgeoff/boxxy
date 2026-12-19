import { appendFile } from 'node:fs/promises';
import path from 'node:path';
import { WringerError, createWringer, findOwnValue, local } from '@wringer/core';
import type { Endpoints, Wringer } from '@wringer/core';
import { isRecord } from '@zgeoff/std';
import { z } from 'zod';
import { exampleFolder } from './harness/constants.ts';
import { runBoxxy, runBoxxyWatch, spawnCommand } from './harness/run-boxxy.ts';
import type { Exec } from './harness/run-boxxy.ts';
import { readMCPTools, runMCP, runMCPTool } from './harness/run-mcp.ts';
import type { MCPClientName, MCPSession } from './harness/run-mcp.ts';

const clientSchema = z
  .enum(['agent', 'reader'])
  .default('agent')
  .describe(
    'The service client to sign in as: agent holds the read and write scopes, reader the read scope only',
  );

const toolsSchema = z.array(z.unknown());
const wordsSchema = z.array(z.string()).min(1);
const eventsSchema = z.array(z.unknown());
const watchedSchema = z.object({ exitCode: z.number(), events: eventsSchema, stderr: z.string() });
const linesArgs = z.strictObject({ item: z.string().min(1).optional() });

// The registry's name is not `boxxy`: gunshi reads a command group named like the program as the
// program itself, so `boxxy run` would lose its flags.
export const verifyRegistry: Wringer = createWringer({ name: 'boxxy-verify' })
  .target('local', {
    mode: 'launch',
    access: 'read-write',
    host: local(),
    launch: (ctx) => ({
      command: ['bun', path.join(import.meta.dir, 'harness', 'main.ts')],

      // the store, the record, the reports and the process worker's folders go under the run
      // folder, so each new run starts from nothing
      env: { BOXXY_VERIFY_DIR: ctx.runDirectory },
      ready: (line) =>
        line['event'] === 'listening'
          ? {
              boxxy: String(line['boxxy']),
              mcp: String(line['mcp']),
              folder: String(line['folder']),
            }
          : null,
    }),
  })
  .command({
    path: ['boxxy', 'run'],
    summary:
      'Run the real `boxxy` CLI with the words after `--`, as the owner of the local server, and print what it printed',
    effect: 'write',
    positionals: ['words'],
    args: z.strictObject({
      words: wordsSchema,
      example: z
        .boolean()
        .optional()
        .describe(
          "Run the CLI in the example deployment's folder, as its author does for `draft put`",
        ),
    }),
    data: z.unknown(),
    run: (args, ctx) => {
      const workingTree = args.example === true ? exampleFolder : undefined;

      return runBoxxyChecked(
        ctx.exec,
        readEndpoint(ctx.endpoints, 'boxxy'),
        args.words,
        workingTree,
      );
    },
  })
  .command({
    path: ['boxxy', 'wait'],
    summary:
      "Wait until the item's flow stops waiting on work it started, then show what `boxxy why` shows for it: its verdict, the keys it read and the runs it wants",
    effect: 'read',
    positionals: ['item'],
    args: z.strictObject({ item: z.string().min(1) }),
    data: z.unknown(),
    timeoutMs: 30_000,
    run: (args, ctx) => waitForVerdict(ctx, args.item),
  })
  .command({
    path: ['boxxy', 'watch'],
    summary:
      'Run `boxxy item watch --awaiting` as the owner for --for-ms, then press Ctrl-C, and show each event it printed with its exit code',
    effect: 'read',
    args: z.strictObject({
      forMs: z
        .number()
        .int()
        .min(100)
        .max(20_000)
        .default(3000)
        .describe('How long the watch runs before the Ctrl-C'),
    }),
    data: watchedSchema,
    timeoutMs: 30_000,
    run: async (args, ctx) => {
      const result = await runBoxxyWatch(
        readEndpoint(ctx.endpoints, 'boxxy'),
        args.forMs,
        ctx.signal,
      );

      return {
        exitCode: result.exitCode,
        events: result.stdout
          .split('\n')
          .filter((line) => line !== '')
          .map((line) => readPrinted(line)),
        stderr: result.stderr,
      };
    },
  })
  .command({
    path: ['boxxy', 'pitch'],
    summary:
      "Append one pitch to the file that the example server's feed reads, and print the line it wrote; the feed delivers it within a second",
    effect: 'write',
    args: z.strictObject({
      pitch: z.string().min(1).describe("The pitch's ID, which no earlier pitch used"),
      topic: z.string().min(1),
      words: z.number().int().positive().optional(),
    }),
    data: z.unknown(),
    run: async (args, ctx) => {
      const line = {
        pitchID: args.pitch,
        topic: args.topic,
        ...(args.words === undefined ? {} : { words: args.words }),
      };

      const file = path.join(readEndpoint(ctx.endpoints, 'folder'), 'pitches.jsonl');

      await appendFile(file, `${JSON.stringify(line)}\n`);

      return line;
    },
  })
  .command({
    path: ['boxxy', 'record'],
    summary:
      'Show the facts the JSONL sink wrote to the record file in this run, oldest first; --item keeps only the facts about one item',
    effect: 'read',
    args: linesArgs,
    data: z.array(z.unknown()),
    run: (args, ctx) =>
      readLines(path.join(readEndpoint(ctx.endpoints, 'folder'), 'record.jsonl'), args.item),
  })
  .command({
    path: ['boxxy', 'reports'],
    summary:
      'Show what the JSONL reporter wrote in this run, oldest first: each report a flow sent and each fact a flow binds; --item keeps only one item',
    effect: 'read',
    args: linesArgs,
    data: z.array(z.unknown()),
    run: (args, ctx) =>
      readLines(path.join(readEndpoint(ctx.endpoints, 'folder'), 'reports.jsonl'), args.item),
  })
  .command({
    path: ['boxxy', 'mcp', 'tools'],
    summary:
      "Sign in at the local server's public door as a service client, and show each tool that `tools/list` serves it, with its description, schemas and annotations",
    effect: 'read',
    args: z.strictObject({ client: clientSchema }),
    data: z.strictObject({ client: z.string(), tools: toolsSchema }),
    run: (args, ctx) => runMCPChecked(ctx, args.client, readMCPTools),
  })
  .command({
    path: ['boxxy', 'mcp', 'call'],
    summary:
      "Sign in at the local server's public door as a service client, call the MCP tool given with --arguments, and show the tool's result; a tool's error result, such as a refusal, is the command's data",
    effect: 'write',
    positionals: ['tool'],
    args: z.strictObject({
      tool: z.string().min(1).describe("The tool's name, such as boxxy_item_file"),
      arguments: z.string().default('{}').describe("The tool's arguments, as one JSON object"),
      client: clientSchema,
    }),
    data: z.strictObject({ client: z.string(), tool: z.string(), result: z.unknown() }),
    run: async (args, ctx) => {
      const toolArgs = readToolArguments(args.arguments);
      const callTool = (session: MCPSession) => runMCPTool(session, args.tool, toolArgs);

      const called = await runMCPChecked(ctx, args.client, callTool);

      return called;
    },
  })

  // the server answers the CLI as the owner, with the example deployment live
  .check({
    name: 'boxxy',
    input: z.strictObject({}),
    data: z.null(),
    timeoutMs: 10_000,
    run: async (_input, ctx) => {
      await runBoxxyChecked(
        (argv) => spawnCommand(argv, ctx.signal),
        readEndpoint(ctx.endpoints, 'boxxy'),
        ['item', 'list'],
      );

      return null;
    },
  })

  // the public door signs in the agent client, and the server lists its tools to it
  .check({
    name: 'mcp',
    input: z.strictObject({}),
    data: z.null(),
    timeoutMs: 10_000,
    run: async (_input, ctx) => {
      const listed = await runMCPChecked(ctx, 'agent', readMCPTools);

      // the SDK answers an empty list, with no request, to a server that advertises no tools
      if (listed.tools.length === 0) {
        throw new WringerError('check-failed', {
          message: 'the door signed in, but lists no tool',
        });
      }

      return null;
    },
  })
  .feature(
    {
      name: 'carry-item',
      summary:
        'The owner files an essay, and boxxy carries it through its steps and a child item to its end',
      area: 'Items',
    },
    {
      name: 'hold-item',
      summary: 'An essay whose outline is refused holds, and the owner closes it',
      area: 'Items',
    },
    {
      name: 'try-copy',
      summary:
        'The owner puts the example as a draft, tries it on a copy of a past essay from one of its steps, and reads each run beside the past one',
      area: 'Drafts and tries',
    },
    {
      name: 'auth-admin',
      summary:
        "The owner registers a public client, enrolls a passkey, and lists and revokes the door's grants",
      area: 'Public door',
    },
    {
      name: 'mcp-tools',
      summary:
        'A service client signs in at the public door, lists the MCP tools, files an item, reads why it waits and sends it a message',
      area: 'Public door',
    },
    {
      name: 'watch-awaiting',
      summary:
        'The owner watches the items that await a message, and sees each one start and stop waiting',
      area: 'Items',
    },
    {
      name: 'pitch-source',
      summary:
        "A writer's pitch reaches the server through a plug-in's feed, and a source files an essay for it",
      area: 'Items',
    },
    {
      name: 'record',
      summary: 'Every fact lands in the record file, and each report in the reports file',
      area: 'Record',
    },
  )
  .build();

// fails the command when the CLI exits non-zero, with what the CLI printed
async function runBoxxyChecked(
  exec: Exec,
  url: string,
  words: readonly string[],
  workingTree?: string,
): Promise<unknown> {
  const result = await runBoxxy(exec, url, words, workingTree);

  if (result.exitCode !== 0) {
    const printed = [result.stderr.trim(), result.stdout.trim()].filter((text) => text !== '');

    throw new WringerError('check-failed', {
      message: `boxxy ${words.join(' ')} exited ${result.exitCode}: ${printed.join('\n')}`,
    });
  }

  return readPrinted(result.stdout.trim());
}

// The CLI prints JSON, apart from `--help` and `--human`, so plain text passes through as text.
function readPrinted(text: string): unknown {
  if (text === '') {
    return null;
  }

  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function readEndpoint(endpoints: Endpoints, name: string): string {
  const value = findOwnValue(endpoints, name);

  if (value === undefined) {
    throw new WringerError('environment', { message: `the local server has no ${name} endpoint` });
  }

  return value;
}

const whySchema = z.looseObject({ verdict: z.looseObject({ kind: z.string() }) });
const waitIntervalMs = 200;

interface WaitContext {
  readonly endpoints: Endpoints;
  readonly signal: AbortSignal;
}

// Dispatch's loop moves an item on its own a short interval after each change, so the wait asks
// again until the stored verdict leaves `waiting`, or the command's signal ends it. wringer refuses
// its exec to a read, so the read runs the CLI itself, and the signal kills a stalled CLI.
async function waitForVerdict(ctx: WaitContext, item: string): Promise<unknown> {
  const url = readEndpoint(ctx.endpoints, 'boxxy');
  const exec: Exec = (argv) => spawnCommand(argv, ctx.signal);

  for (;;) {
    const answer = await runBoxxyChecked(exec, url, ['why', item]);

    const why = whySchema.parse(answer);

    if (why.verdict.kind !== 'waiting') {
      return why;
    }

    ctx.signal.throwIfAborted();

    await Bun.sleep(waitIntervalMs);
  }
}

// A fact names its item, or null when it is about none, such as a refused `item list`; a report
// names its item, and the reporter writes a bound fact under `fact`.
const lineSchema = z.looseObject({
  item: z.string().nullable().optional(),
  fact: z.looseObject({ item: z.string().optional() }).optional(),
});

// each line of a JSON-lines file, or only those about the item; a file not written yet holds none
async function readLines(file: string, item: string | undefined): Promise<unknown[]> {
  const text = await Bun.file(file)
    .text()
    .catch((error: unknown) => {
      if (isMissingFileError(error)) {
        return '';
      }

      throw error;
    });

  const lines = text
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => lineSchema.parse(JSON.parse(line)));

  return item === undefined
    ? lines
    : lines.filter((line) => (line.fact?.item ?? line.item) === item);
}

function isMissingFileError(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}

interface MCPContext {
  readonly endpoints: Endpoints;
  readonly signal: AbortSignal;
}

// Fails the command with the SDK's message for a failed sign-in, a transport error, an unknown tool
// or a result the SDK refuses. The end of the command's signal passes through as it is.
async function runMCPChecked<T>(
  ctx: MCPContext,
  client: MCPClientName,
  use: (session: MCPSession) => Promise<T>,
): Promise<T> {
  const signIn = { mcpURL: readEndpoint(ctx.endpoints, 'mcp'), client, signal: ctx.signal };

  try {
    return await runMCP(signIn, use);
  } catch (error) {
    ctx.signal.throwIfAborted();

    throw new WringerError('check-failed', {
      message: Error.isError(error) ? error.message : String(error),
    });
  }
}

// The tool's arguments as the JSON gave them, own keys and all, or a usage error for text that
// isn't one JSON object.
function readToolArguments(text: string): Record<string, unknown> {
  const parsed = readPrinted(text);

  if (!isRecord(parsed)) {
    throw new WringerError('usage', {
      message: `--arguments takes one JSON object, such as '{"item":"memo-1"}'; it got ${text}`,
    });
  }

  return parsed;
}
