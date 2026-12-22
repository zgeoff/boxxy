import type { EvaluatorReply, EvaluatorRequest } from '@boxxy/engine';
import { makeRequestAnswerer } from '@boxxy/versions';
import { createBackgroundWork } from '@zgeoff/std';
import type { ChildMessage } from './child-message-schema.ts';
import { parentMessageSchema } from './parent-message-schema.ts';

// The evaluator's own process. The server sends it one bundle, then one request at a time, and
// it answers each over the IPC channel.

// A callback a flow chains on a handle without awaiting it can throw during the drain, and nothing
// in the engine catches that rejection, so the evaluator logs it and goes on.
process.on('unhandledRejection', (reason) => {
  const message = Error.isError(reason) ? reason.message : String(reason);

  console.error(`the evaluator caught a rejection that escaped a flow: ${message}`);
});

// Nothing stops it: the server ends an evaluator by killing its process.
const background = createBackgroundWork({
  onError: (error, label) => {
    const message = Error.isError(error) ? error.message : String(error);

    console.error(`the evaluator failed to ${label}: ${message}`);
  },
});

let answer: ((request: EvaluatorRequest) => Promise<EvaluatorReply>) | null = null;

process.on('message', (raw: unknown) => {
  const message = parentMessageSchema.parse(raw);

  if (message.kind === 'load') {
    answer = makeRequestAnswerer({
      load: message.load,
      drain: () =>
        new Promise<void>((resolve) => {
          setImmediate(resolve);
        }),
    });

    writeToParent({ kind: 'ready' });

    return;
  }

  if (answer === null) {
    throw new Error('the evaluator got a request before its bundle');
  }

  const answerRequest = answer;

  background.run('answer a request', () => writeReply(answerRequest, message.id, message.request));
});

async function writeReply(
  answerRequest: (request: EvaluatorRequest) => Promise<EvaluatorReply>,
  id: number,
  request: EvaluatorRequest,
): Promise<void> {
  // A reply that throws, or holds a value structured cloning refuses, still answers the server, so
  // the request fails with its reason instead of waiting out the time limit.
  try {
    const reply = await answerRequest(request);

    writeToParent({ kind: 'reply', id, reply });
  } catch (error) {
    const message = Error.isError(error) ? error.message : String(error);

    writeToParent({ kind: 'reply', id, reply: { kind: 'load-failed', message } });
  }
}

function writeToParent(message: ChildMessage): void {
  process.send?.(message);
}
