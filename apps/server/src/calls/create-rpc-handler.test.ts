import { expect, onTestFinished, test } from 'bun:test';
import { os } from '@orpc/server';
import invariant from 'tiny-invariant';
import { createRPCHandler } from './create-rpc-handler.ts';

test('it pings a quiet stream within the idle timeout', async () => {
  const router = {
    watch: os.handler(async function* watchNothing() {
      yield* [];

      await Promise.withResolvers<never>().promise;
    }),
  };

  const handler = createRPCHandler(router, 1);
  const startedAtMs = Date.now();

  const handled = await handler.handle(
    new Request('http://boxxy.test/rpc/watch', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ json: null }),
    }),
    { prefix: '/rpc', context: {} },
  );

  const reader = handled.response?.body?.pipeThrough(new TextDecoderStream()).getReader();

  invariant(reader, 'the handler answered with no body');
  onTestFinished(() => reader.cancel());

  let text = '';

  // the first comment opens the stream, and the second is the first ping
  while (text.split('\n\n').length < 3) {
    const chunk = await reader.read();

    invariant(!chunk.done, 'the stream ended');

    text += chunk.value;
  }

  expect({ text, isWithinIdleTimeout: Date.now() - startedAtMs < 1000 }).toStrictEqual({
    text: ': \n\n: \n\n',
    isWithinIdleTimeout: true,
  });
});
