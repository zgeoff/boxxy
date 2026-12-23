import { expect, test } from 'bun:test';
import { createFakeClock } from '@zgeoff/testing/clock';
import { createWorkerDeadline } from './create-worker-deadline.ts';

test('it gives the next run an answer that came late, as soon as the call ends', async () => {
  const clock = createFakeClock();
  const deadline = createWorkerDeadline<string>(clock);
  const first = Promise.withResolvers<string>();
  let calls = 0;

  const call = () => {
    calls += 1;

    return calls === 1 ? first.promise : Promise.resolve('second answer');
  };

  const late = Promise.allSettled([deadline.run('at_1', call)]);

  clock.advance(60_000);

  await late;

  first.resolve('first answer');

  await first.promise;

  const answer = await deadline.run('at_1', call);

  expect({ answer, calls }).toStrictEqual({ answer: 'first answer', calls: 1 });
});

test('it calls the worker again after a call that failed late', async () => {
  const clock = createFakeClock();
  const deadline = createWorkerDeadline<string>(clock);
  const first = Promise.withResolvers<string>();
  const late = Promise.allSettled([deadline.run('at_1', () => first.promise)]);

  clock.advance(60_000);

  await late;

  first.reject(new Error('the host is down'));

  await Promise.allSettled([first.promise]);

  const answer = await deadline.run('at_1', () => Promise.resolve('second answer'));

  expect(answer).toBe('second answer');
});
