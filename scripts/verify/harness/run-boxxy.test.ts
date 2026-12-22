import { expect, test } from 'bun:test';
import { runUntilInterrupt, spawnCommand } from './run-boxxy.ts';

test('#spawnCommand throws the reason of a signal that ended before the call', async () => {
  const reason = new DOMException('The deadline passed.', 'TimeoutError');

  await expect(spawnCommand(['true'], AbortSignal.abort(reason))).rejects.toBe(reason);
});

test('#runUntilInterrupt presses Ctrl-C once the process has printed the number of lines given', async () => {
  const script = `
    console.log('first');
    process.on('SIGINT', () => process.exit(0));
    setTimeout(() => console.log('second'), 100);
    setInterval(() => {}, 1000);
  `;

  const result = await runUntilInterrupt(
    [process.execPath, '-e', script],
    {},
    { forMs: 60_000, untilEvents: 2 },
    AbortSignal.timeout(4000),
  );

  expect(result).toStrictEqual({ exitCode: 0, stdout: 'first\nsecond\n', stderr: '' });
});

test('#runUntilInterrupt presses Ctrl-C at its time limit when fewer lines than the number given arrive', async () => {
  const script = `
    console.log('first');
    process.on('SIGINT', () => process.exit(0));
    setTimeout(() => console.log('second'), 100);
    setInterval(() => {}, 1000);
  `;

  const result = await runUntilInterrupt(
    [process.execPath, '-e', script],
    {},
    { forMs: 1000, untilEvents: 3 },
    AbortSignal.timeout(4000),
  );

  expect(result).toStrictEqual({ exitCode: 0, stdout: 'first\nsecond\n', stderr: '' });
});
