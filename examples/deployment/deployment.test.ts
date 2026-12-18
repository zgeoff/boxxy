import { expect, test } from 'bun:test';
import { checkDeployment } from '@boxxy/kit';
import deployment from './deployment.ts';

test('it passes the check on a server that hosts the writing plug-in, fn, proc and the JSONL reporter', () => {
  const checked = checkDeployment({
    deployment,
    live: null,
    workers: ['fn', 'proc'],
    functions: ['outline-by-rule', 'quick-draft', 'proofread-by-rule'],
    processes: ['careful-draft'],
    reporters: ['jsonl-file'],
    events: ['pitch-received'],
  });

  expect(checked).toMatchObject({ ok: true });
});

test('it faults a server install that lacks the careful draft process', () => {
  const checked = checkDeployment({
    deployment,
    live: null,
    workers: ['fn', 'proc'],
    functions: ['outline-by-rule', 'quick-draft', 'proofread-by-rule'],
    processes: [],
    reporters: ['jsonl-file'],
    events: ['pitch-received'],
  });

  expect(checked).toMatchObject({
    ok: false,
    failure: [expect.objectContaining({ kind: 'unknown-process' })],
  });
});

test('it faults a server install that feeds no pitches', () => {
  const checked = checkDeployment({
    deployment,
    live: null,
    workers: ['fn', 'proc'],
    functions: ['outline-by-rule', 'quick-draft', 'proofread-by-rule'],
    processes: ['careful-draft'],
    reporters: ['jsonl-file'],
    events: [],
  });

  expect(checked).toMatchObject({
    ok: false,
    failure: [{ kind: 'source-never-fires', source: 'pitch-to-essay', event: 'pitch-received' }],
  });
});
