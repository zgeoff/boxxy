import { expect, test } from 'bun:test';
import { getProcedureContractOrThrow } from '@orpc/contract';
import { buildCLISnapshot } from '@zgeoff/orpc-cli';
import { z } from 'zod';
import { procedures } from './constants.ts';
import { contract } from './contract.ts';
import { declaredErrors } from './declared-errors.ts';
import { findProcedureMeta } from './find-procedure-meta.ts';

test.each([
  ['build', 'read', true],
  ['check', 'read', true],
  ['history.pull', 'read', false],
  ['plan', 'read', false],
  ['draft.put', 'write', false],
  ['try.file', 'write', false],
  ['why', 'read', false],
  ['item.file', 'write', false],
  ['item.send', 'write', false],
  ['item.get', 'read', false],
  ['item.list', 'read', false],
  ['item.edit', 'write', false],
  ['item.close', 'write', false],
  ['run.retry', 'write', false],
  ['run.cancel', 'write', false],
  ['versions.put', 'write', false],
] as const)(
  'it gives the procedure %s the effect %s and its local-only mark',
  (name, effect, localOnly) => {
    const procedure = getProcedureContractOrThrow(contract, name.split('.'));

    expect(findProcedureMeta(procedure)).toStrictEqual({ name, effect, localOnly });
  },
);

test('it names every procedure in the table that middleware reads by name', () => {
  expect(Object.keys(procedures).toSorted()).toStrictEqual([
    'build',
    'check',
    'draft.put',
    'history.pull',
    'item.close',
    'item.edit',
    'item.file',
    'item.get',
    'item.list',
    'item.send',
    'plan',
    'run.cancel',
    'run.retry',
    'try.file',
    'versions.put',
    'why',
  ]);
});

test('it generates one CLI command per procedure, and skips none', () => {
  const commandSchema = z.object({ path: z.string() });

  const snapshotSchema = z.object({
    commands: z.record(z.string(), commandSchema),
    skipped: z.array(z.unknown()),
  });

  const text = buildCLISnapshot({ name: 'boxxy', contract });

  expect(snapshotSchema.parse(JSON.parse(text))).toStrictEqual({
    commands: {
      build: { path: 'build' },
      check: { path: 'check' },
      'draft put': { path: 'draft.put' },
      'history pull': { path: 'history.pull' },
      'item close': { path: 'item.close' },
      'item edit': { path: 'item.edit' },
      'item file': { path: 'item.file' },
      'item get': { path: 'item.get' },
      'item list': { path: 'item.list' },
      'item send': { path: 'item.send' },
      plan: { path: 'plan' },
      'run cancel': { path: 'run.cancel' },
      'run retry': { path: 'run.retry' },
      'try file': { path: 'try.file' },
      'versions put': { path: 'versions.put' },
      why: { path: 'why' },
    },
    skipped: [],
  });
});

test.each([
  'build',
  'check',
  'history.pull',
  'plan',
  'draft.put',
  'try.file',
  'why',
  'item.file',
  'item.send',
  'item.get',
  'item.list',
  'item.edit',
  'item.close',
  'run.retry',
  'run.cancel',
  'versions.put',
])('it declares call_refused on the procedure %s', (name) => {
  const procedure = getProcedureContractOrThrow(contract, name.split('.'));

  expect(procedure['~orpc'].errorMap).toContainKey('call_refused');
});

test.each(Object.entries(declaredErrors))(
  'it gives the declared error %s a default next command and family',
  async (_code, item) => {
    const data = await item.data['~standard'].validate({});

    expect(data).toStrictEqual({
      value: { next: expect.stringMatching(/^boxxy /u), family: expect.any(String) },
    });
  },
);

test.each([
  ['item.file', { type: 'idea', key: 'idea/login-loop', fields: {} }],
  ['item.send', { item: '', message: 'goAhead', value: null }],
  ['plan', { files: {}, sample: -1 }],
  ['try.file', { draft: 'd_7c1e', from: 'item-412' }],
  ['run.retry', { item: 'item-412' }],
])('it refuses an input to %s that breaks its schema', async (name, input) => {
  const procedure = getProcedureContractOrThrow(contract, name.split('.'));
  const [schema] = procedure['~orpc'].inputSchemas ?? [];

  const result = await schema?.['~standard'].validate(input);

  expect(result).toStrictEqual({
    issues: expect.toBeArrayOfSize(1),
  });
});
