import { expect, test } from 'bun:test';
import { createScriptedSender } from './create-scripted-sender.ts';

test('it answers each send with the next answer, and counts the sends', async () => {
  const sender = createScriptedSender(['first', 'second']);
  const answers = [await sender.send(), await sender.send()];

  expect({ answers, sends: sender.readSendCount() }).toStrictEqual({
    answers: ['first', 'second'],
    sends: 2,
  });
});

test('it answers undefined when the script holds it', async () => {
  const sender = createScriptedSender([undefined]);

  await expect(sender.send()).resolves.toBeUndefined();
});

test('it rejects a send past the script', async () => {
  const sender = createScriptedSender(['first']);

  await sender.send();

  await expect(sender.send()).rejects.toThrow(
    'the request was sent more times than its script answers',
  );
});
