import { expect, test } from 'bun:test';
import { $ } from 'bun';

test('it ignores the verify evidence that wringer writes under .wringer/', async () => {
  const result = await $`git check-ignore --no-index .wringer/evidence.json`
    .cwd(import.meta.dir)
    .quiet()
    .nothrow();

  expect(result.exitCode).toBe(0);
});
