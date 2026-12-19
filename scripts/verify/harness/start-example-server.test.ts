import { expect, test } from 'bun:test';
import { registerTestCleanup, waitFor } from '@zgeoff/testing';
import { createTempDir } from '@zgeoff/testing/fs';
import { z } from 'zod';
import { runBoxxy, spawnCommand } from './run-boxxy.ts';
import { startExampleServer } from './start-example-server.ts';

async function setupTest() {
  const server = await startExampleServer(createTempDir('boxxy-verify').path);

  // on the temp folder's registry, which runs last first, so the server stops before its folder goes
  registerTestCleanup(() => server.stop());

  const boxxy = async (words: readonly string[]): Promise<unknown> => {
    const result = await runBoxxy(spawnCommand, server.url, words);

    if (result.exitCode !== 0) {
      throw new Error(`boxxy ${words.join(' ')} exited ${result.exitCode}: ${result.stderr}`);
    }

    return JSON.parse(result.stdout);
  };

  const whySchema = z.object({ verdict: z.looseObject({ kind: z.string() }) });

  // waits for the item's stored verdict to leave `waiting`
  const readSettledVerdict = (item: string) =>
    waitFor(
      async () => {
        const answer = await boxxy(['why', item]);

        const why = whySchema.parse(answer);

        if (why.verdict.kind === 'waiting') {
          throw new Error(`${item} is still waiting`);
        }

        return why.verdict;
      },
      { intervalMs: 100, label: `${item} to settle` },
    );

  return { server, boxxy, readSettledVerdict };
}

test('it carries a filed essay through its outline, a draft race and a proofread item to its end', async () => {
  const ctx = await setupTest();

  await ctx.boxxy([
    'item',
    'file',
    '--type',
    'essay',
    '--key',
    'essay-tides',
    '--title',
    'Tides',
    '--fields',
    '{"topic":"Tides","words":800}',
  ]);

  const verdict = await ctx.readSettledVerdict('essay-tides');

  expect(verdict).toStrictEqual({
    kind: 'end',
    reason: 'published',
    value: {
      text: 'Tides\n\nOpening: Tides\n\nMiddle: Tides\n\nClose: Tides',
      proofread: 'clean',
    },
  });
});

test('it holds a filed essay whose outline is refused', async () => {
  const ctx = await setupTest();

  await ctx.boxxy([
    'item',
    'file',
    '--type',
    'essay',
    '--key',
    'essay-rivers',
    '--title',
    'Every river',
    '--fields',
    '{"topic":"Every river","words":9000}',
  ]);

  const verdict = await ctx.readSettledVerdict('essay-rivers');

  expect(verdict).toStrictEqual({
    kind: 'hold',
    reason: 'outline refused: 9000 words is more than one outline holds (2000)',
    key: 'outline/1',
  });
});

test('it lets the owner register a client and get an enrollment link through the CLI', async () => {
  const ctx = await setupTest();

  const added = await ctx.boxxy([
    'auth',
    'clients',
    'add',
    'Notes app',
    '--redirect-uri',
    'https://notes.example/callback',
  ]);

  const enrolled = await ctx.boxxy(['auth', 'enroll']);
  const listed = await ctx.boxxy(['auth', 'clients', 'list']);

  expect({ added, enrolled, listed }).toStrictEqual({
    added: { client: expect.any(String), name: 'Notes app' },
    enrolled: {
      token: expect.any(String),
      link: expect.stringContaining('https://boxxy.example/'),
    },
    listed: {
      clients: [
        expect.objectContaining({
          name: 'Notes app',
          redirectURIs: ['https://notes.example/callback'],
        }),
      ],
    },
  });
});
