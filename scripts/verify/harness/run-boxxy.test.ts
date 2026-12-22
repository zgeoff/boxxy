import { expect, test } from 'bun:test';
import { spawnCommand } from './run-boxxy.ts';

test('#spawnCommand throws the reason of a signal that ended before the call', async () => {
  const reason = new DOMException('The deadline passed.', 'TimeoutError');

  await expect(spawnCommand(['true'], AbortSignal.abort(reason))).rejects.toBe(reason);
});
