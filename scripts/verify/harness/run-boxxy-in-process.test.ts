import { expect, test } from 'bun:test';
import { cliPath } from './constants.ts';
import { runBoxxyInProcess } from './run-boxxy-in-process.ts';
import { spawnCommand } from './run-boxxy.ts';

test('it returns the exit code and all the text that the CLI process prints for the same words', async () => {
  const spawned = await spawnCommand([process.execPath, cliPath, '--help']);
  const result = await runBoxxyInProcess('http://127.0.0.1:9', ['--help']);

  expect({ result, spawned }).toStrictEqual({
    result: { exitCode: 0, stdout: spawned.stdout, stderr: '' },
    spawned: { exitCode: 0, stdout: expect.stringMatching(/^USAGE:\n {2}boxxy /u), stderr: '' },
  });
});

test('it prints the same version as the CLI process', async () => {
  const spawned = await spawnCommand([process.execPath, cliPath, '--version']);
  const result = await runBoxxyInProcess('http://127.0.0.1:9', ['--version']);

  expect({ result, spawned }).toStrictEqual({
    result: { exitCode: 0, stdout: spawned.stdout, stderr: '' },
    spawned: { exitCode: 0, stdout: expect.stringMatching(/^\d+\.\d+\.\d+\n$/u), stderr: '' },
  });
});

test('it returns the exit code and the error the CLI printed to stderr for an unknown command', async () => {
  const result = await runBoxxyInProcess('http://127.0.0.1:9', ['nosuch']);

  expect(result).toStrictEqual({
    exitCode: 2,
    stdout: '',
    stderr: '{"error":{"kind":"usage","message":"Command not found: nosuch."}}\n',
  });
});
