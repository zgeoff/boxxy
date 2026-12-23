import { expect, test } from 'bun:test';
import { runBoxxyInProcess } from './run-boxxy-in-process.ts';

test('it returns the exit code and the text the CLI printed to stdout', async () => {
  const result = await runBoxxyInProcess('http://127.0.0.1:9', ['--help']);

  expect(result).toStrictEqual({
    exitCode: 0,
    stdout: expect.stringMatching(/^USAGE:\n {2}boxxy /u),
    stderr: '',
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
