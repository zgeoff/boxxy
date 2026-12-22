import { expect, test } from 'bun:test';
import { buildMockSessionResult } from './build-mock-session-result.ts';
import { buildStubQuery } from './build-stub-query.ts';

test('it yields the next script and records the call', async () => {
  const result = buildMockSessionResult();
  const stub = buildStubQuery([{ messages: [{ type: 'assistant' }, result] }]);

  const messages = await Array.fromAsync(stub.runQuery({ prompt: 'Build it.', options: {} }));

  expect({ messages, calls: stub.calls }).toStrictEqual({
    messages: [{ type: 'assistant' }, result],
    calls: [{ prompt: 'Build it.', options: {} }],
  });
});

test('it throws after the messages of a script that throws', async () => {
  const stub = buildStubQuery([
    { messages: [], throwsAfter: 'Claude Code process exited with code 1' },
  ]);

  const drained = Array.fromAsync(stub.runQuery({ prompt: 'Build it.', options: {} }));

  await expect(drained).rejects.toThrow('Claude Code process exited with code 1');
});

test('it holds a held script until its abort controller fires, then throws', async () => {
  const abortController = new AbortController();

  const stub = buildStubQuery([{ messages: [], holdsUntilAbort: true }]);

  const drained = Array.fromAsync(
    stub.runQuery({ prompt: 'Build it.', options: { abortController } }),
  );

  abortController.abort();

  await expect(drained).rejects.toThrow('aborted');
});
