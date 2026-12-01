import { expect, test } from 'bun:test';
import { attemptCommands } from '../commands/attempt-commands.ts';
import { formatSessionGuide } from './format-session-guide.ts';

test('it names the phase and each outcome of the close-out', () => {
  const guide = formatSessionGuide({
    phase: 'triage',
    outcomes: ['accepted', 'duplicate', 'declined'],
  });

  expect(guide).toContain('attempt at the triage phase');
  expect(guide).toContain('with one of these outcomes: accepted, duplicate, declined.');
});

test('it names the six session commands', () => {
  const guide = formatSessionGuide({ phase: 'build', outcomes: ['built'] });

  const commands = new Set(guide.match(/boxxy attempt [a-z-]+/gu));

  expect([...commands]).toStrictEqual([
    'boxxy attempt current',
    'boxxy attempt list-items',
    'boxxy attempt show-item',
    'boxxy attempt note',
    'boxxy attempt evidence',
    'boxxy attempt close-out',
  ]);
});

test('it names only flags that the session commands take', () => {
  const guide = formatSessionGuide({ phase: 'build', outcomes: ['built'] });

  const flags = new Set(guide.match(/--[a-z-]+/gu));
  const options = new Set(attemptCommands.flatMap((command) => Object.keys(command.options)));

  expect([...flags]).toStrictEqual(['text', 'kind', 'ref', 'observed'].map((name) => `--${name}`));
  expect([...flags].filter((flag) => !options.has(flag.slice(2)))).toStrictEqual([]);
});

test('it says that a session without a valid close-out fails', () => {
  const guide = formatSessionGuide({ phase: 'review', outcomes: ['passed'] });

  expect(guide).toEndWith('A session that ends without a valid close-out fails.');
});

test('it says the task is in the launch prompt and what attempt current gives', () => {
  const guide = formatSessionGuide({ phase: 'build', outcomes: ['built'] });

  expect(guide).toContain('Your whole task is in the launch prompt');

  expect(guide).toContain(
    '`boxxy attempt current` for the attempt ID and the JSON Schema of the close-out body',
  );
});

test('it says that the input is the input field of attempt current', () => {
  const guide = formatSessionGuide({ phase: 'build', outcomes: ['built'] });

  expect(guide).toContain(
    'Your input is the `input` field of the JSON that `boxxy attempt current` prints',
  );
});

test('it names only the evidence kinds that a session runs itself', () => {
  const guide = formatSessionGuide({ phase: 'build', outcomes: ['built'] });

  expect(guide).toContain('`boxxy attempt evidence --kind <test|live-check> --ref');
});

test('it says to close out without waiting for CI, and how to cite a verify verdict', () => {
  const guide = formatSessionGuide({ phase: 'build', outcomes: ['built'] });

  expect(guide).toContain(
    'Close out without waiting for CI. For a `bun verify` feature, use `live-check`, with the feature name in `--ref` and the verdict that `bun verify done` gave on your machine in `--observed`.',
  );
});

test('it says how to cite a CI check that boxxy records while it runs', () => {
  const guide = formatSessionGuide({ phase: 'build', outcomes: ['built'] });

  expect(guide).toContain(
    'To cite a CI check that proves a line, such as one only CI can run, record it with `--kind check --ref <check name>` once the pull request is open. boxxy records it while it runs, and the merge waits for it to pass.',
  );
});

test('it says what --ref takes, and that the close-out cites the evidence ID', () => {
  const guide = formatSessionGuide({ phase: 'build', outcomes: ['built'] });

  expect(guide).toContain(
    '`--ref` takes a test file and name, or the URL or command of a live check. `boxxy attempt close-out` takes no `--ref`: its body cites the ID that `boxxy attempt evidence` printed.',
  );
});

test('it names the evidence kind of a screenshot, a measurement and a diff', () => {
  const guide = formatSessionGuide({ phase: 'build', outcomes: ['built'] });

  expect(guide).toContain(
    'For a screenshot, use `live-check`, with the page or command in `--ref` and what it shows in `--observed`. For a measurement, use `live-check`, with the command in `--ref` and the number and its unit in `--observed`, or `test` when a test asserts it. A diff is no evidence kind: cite the test or live check that shows what it changes.',
  );
});

test('it says to store a progress note before a long step, and to run a long command in the background', () => {
  const guide = formatSessionGuide({ phase: 'build', outcomes: ['built'] });

  expect(guide).toContain(
    [
      'Before any long step, store a progress note with `boxxy attempt note --text <what you did and what is next>`. When this attempt fails, the next attempt reads your notes.',
      'Run any command that may take more than a couple of minutes, such as a full test run, a typecheck or a commit hook, in the background: boxxy fails a session that sends no hook event for its silence limit.',
    ].join('\n'),
  );
});

test('it names the evidence kind of a long log, and where its link goes', () => {
  const guide = formatSessionGuide({ phase: 'build', outcomes: ['built'] });

  expect(guide).toContain(
    'For a log too long for `--observed`, such as the raw runs of a benchmark, upload it to a place that outlives this machine. Then use `live-check`, with the link in `--ref` and what the log shows in `--observed`.',
  );
});
