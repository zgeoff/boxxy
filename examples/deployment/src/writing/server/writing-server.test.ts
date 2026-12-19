import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import invariant from 'tiny-invariant';
import { writingProcesses, writingServer } from './writing-server.ts';

function setupTest() {
  const server = writingServer({
    path: '/tmp/boxxy-test/pitches.jsonl',
    pollMs: 1000,
    log: () => {},
  });

  const context = {
    signal: new AbortController().signal,
    attemptId: 'attempt-1',
    try: null,
    timeoutMinutes: null,
  };

  return {
    outline: (input: unknown, maxWords: number) =>
      server.functions['outline-by-rule']?.run(input, { ...context, settings: { maxWords } }),
    quickDraft: (input: unknown) =>
      server.functions['quick-draft']?.run(input, { ...context, settings: {} }),
    proofread: (input: unknown, mark: string) =>
      server.functions['proofread-by-rule']?.run(input, { ...context, settings: { mark } }),
  };
}

test('it outlines a topic within the word limit in three sections', async () => {
  const ctx = setupTest();

  const result = await ctx.outline({ topic: 'Tides', words: 800 }, 2000);

  expect(result).toStrictEqual({
    outcome: 'outlined',
    value: { sections: ['Opening: Tides', 'Middle: Tides', 'Close: Tides'] },
  });
});

test('it refuses to outline a topic over the word limit', async () => {
  const ctx = setupTest();

  const result = await ctx.outline({ topic: 'Tides', words: 9000 }, 2000);

  expect(result).toStrictEqual({
    outcome: 'refused',
    value: { reason: '9000 words is more than one outline holds (2000)' },
  });
});

test('it drafts quickly by joining the topic and its sections', async () => {
  const ctx = setupTest();

  const result = await ctx.quickDraft({ topic: 'Tides', sections: ['Opening', 'Close'] });

  expect(result).toStrictEqual({
    outcome: 'drafted',
    value: { text: 'Tides\n\nOpening\n\nClose' },
  });
});

test('it proofreads a text with no mark as clean', async () => {
  const ctx = setupTest();

  const result = await ctx.proofread({ text: 'Tides' }, 'TODO');

  expect(result).toStrictEqual({ outcome: 'clean', value: {} });
});

test('it marks each line of a proofread text that holds the mark', async () => {
  const ctx = setupTest();

  const result = await ctx.proofread({ text: 'Tides\nTODO: the moon' }, 'TODO');

  expect(result).toStrictEqual({
    outcome: 'marked',
    value: { notes: ['resolve "TODO" in: TODO: the moon'] },
  });
});

test('it drafts carefully, in a command of its own, the same text the quick draft gives', async () => {
  const folder = await mkdtemp(path.join(tmpdir(), 'boxxy-test-'));

  onTestFinished(() => rm(folder, { recursive: true, force: true }));

  const [body] = writingProcesses;

  invariant(body);

  const argv = body.run.command({ topic: 'Tides', sections: ['Opening', 'Close'] }, {});

  const command = Bun.spawn([...argv], {
    cwd: folder,
    env: { ...body.run.env(null) },
    stdout: 'pipe',
  });

  const stdout = await new Response(command.stdout).text();

  const code = await command.exited;
  const outcome = await body.run.outcome(folder, { code, stdout, stderr: '' });

  expect(outcome).toStrictEqual({
    result: { outcome: 'drafted', value: { text: 'Tides\n\nOpening\n\nClose' } },
  });
});
