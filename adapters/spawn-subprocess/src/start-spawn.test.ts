import { expect, test } from 'bun:test';
import { startSpawn } from './start-spawn.ts';

test('it starts the command in the folder with the env it is given', async () => {
  const child = startSpawn(['sh', '-c', 'printf "%s:%s" "$WIDGET" "$(pwd)"'], {
    cwd: '/',
    env: { WIDGET: 'gear', PATH: process.env['PATH'] },
  });

  const [stdout, code] = await Promise.all([child.stdout.text(), child.exited]);

  expect({ stdout, code }).toStrictEqual({ stdout: 'gear:/', code: 0 });
});

test('it pipes the output of stderr and closes the input', async () => {
  const child = startSpawn(['sh', '-c', 'cat; echo oops >&2; exit 3'], {
    cwd: '/',
    env: { PATH: process.env['PATH'] },
  });

  const [stdout, stderr, code] = await Promise.all([
    child.stdout.text(),
    child.stderr.text(),
    child.exited,
  ]);

  expect({ stdout, stderr, code }).toStrictEqual({ stdout: '', stderr: 'oops\n', code: 3 });
});
