import { expect, test } from 'bun:test';
import { ORPCError } from '@orpc/client';
import {
  getAsyncIteratorObjectSchemasDetails,
  getProcedureContractOrThrow,
  reconcileORPCError,
} from '@orpc/contract';
import { getMcpToolMeta } from '@orpc/mcp';
import { buildCLISnapshot } from '@zgeoff/orpc-cli';
import { z } from 'zod';
import { procedures } from './constants.ts';
import { contract } from './contract.ts';
import { declaredErrors } from './declared-errors.ts';
import { findDeclaredErrorTool } from './find-declared-error-tool.ts';
import { findErrorMap } from './find-error-map.ts';
import { findProcedureMeta } from './find-procedure-meta.ts';

test.each([
  ['build', 'read', true],
  ['check', 'read', true],
  ['history.pull', 'read', false],
  ['deployment.plan', 'read', false],
  ['draft.put', 'write', false],
  ['draft.list', 'read', false],
  ['try.file', 'write', false],
  ['try.get', 'read', false],
  ['item.file', 'write', false],
  ['item.send', 'write', false],
  ['item.get', 'read', false],
  ['item.list', 'read', false],
  ['item.edit', 'write', false],
  ['item.close', 'write', false],
  ['item.why', 'read', false],
  ['item.types', 'read', false],
  ['item.watch', 'read', false],
  ['run.retry', 'write', false],
  ['run.cancel', 'write', false],
  ['versions.put', 'write', false],
  ['auth.passkey.enroll', 'write', false],
  ['auth.client.add', 'write', false],
  ['auth.client.list', 'read', false],
  ['auth.client.remove', 'write', false],
  ['auth.grant.list', 'read', false],
  ['auth.grant.remove', 'write', false],
] as const)(
  'it gives the procedure %s the effect %s and its local-only mark',
  (name, effect, localOnly) => {
    const procedure = getProcedureContractOrThrow(contract, name.split('.'));

    expect(findProcedureMeta(procedure)).toStrictEqual({ name, effect, localOnly });
  },
);

test.each(
  Object.keys(procedures).filter(
    (name) => name !== 'deployment.plan' && name !== 'item.watch' && !name.startsWith('auth.'),
  ),
)('it gives the procedure %s an MCP tool name, description and annotations', (name) => {
  const procedure = getProcedureContractOrThrow(contract, name.split('.'));
  const effect = findProcedureMeta(procedure)?.effect;

  expect(getMcpToolMeta(procedure)).toStrictEqual({
    name: `boxxy_${name.replaceAll('.', '_')}`,
    description: expect.stringMatching(/^[A-Z].+\. .+\. .+\.$/u),
    annotations: expect.objectContaining({ readOnlyHint: effect === 'read', openWorldHint: false }),
  });
});

test('it gives the plan no MCP tool, because the server refuses every plan', () => {
  expect(getMcpToolMeta(contract.deployment.plan)).toBeUndefined();
});

test('it gives item.watch no MCP tool, because an MCP tool call must end', () => {
  expect(getMcpToolMeta(contract.item.watch)).toBeUndefined();
});

test.each(Object.keys(procedures).filter((name) => name.startsWith('auth.')))(
  'it gives the procedure %s no MCP tool, so /mcp never serves it',
  (name) => {
    const procedure = getProcedureContractOrThrow(contract, name.split('.'));

    expect(getMcpToolMeta(procedure)).toBeUndefined();
  },
);

test('it names every procedure in the table that middleware reads by name', () => {
  expect(Object.keys(procedures).toSorted()).toStrictEqual([
    'auth.client.add',
    'auth.client.list',
    'auth.client.remove',
    'auth.grant.list',
    'auth.grant.remove',
    'auth.passkey.enroll',
    'build',
    'check',
    'deployment.plan',
    'draft.list',
    'draft.put',
    'history.pull',
    'item.close',
    'item.edit',
    'item.file',
    'item.get',
    'item.list',
    'item.send',
    'item.types',
    'item.watch',
    'item.why',
    'run.cancel',
    'run.retry',
    'try.file',
    'try.get',
    'versions.put',
  ]);
});

test('it generates one CLI command per procedure, and skips only item.watch, whose output streams', () => {
  const commandSchema = z.object({ path: z.string() });

  const snapshotSchema = z.object({
    commands: z.record(z.string(), commandSchema),
    skipped: z.array(z.unknown()),
  });

  const text = buildCLISnapshot({ name: 'boxxy', contract });

  expect(snapshotSchema.parse(JSON.parse(text))).toStrictEqual({
    commands: {
      'auth client add': { path: 'auth.client.add' },
      'auth passkey enroll': { path: 'auth.passkey.enroll' },
      'auth client list': { path: 'auth.client.list' },
      'auth grant list': { path: 'auth.grant.list' },
      'auth client remove': { path: 'auth.client.remove' },
      'auth grant remove': { path: 'auth.grant.remove' },
      build: { path: 'build' },
      check: { path: 'check' },
      'deployment plan': { path: 'deployment.plan' },
      'draft list': { path: 'draft.list' },
      'draft put': { path: 'draft.put' },
      'history pull': { path: 'history.pull' },
      'item close': { path: 'item.close' },
      'item edit': { path: 'item.edit' },
      'item file': { path: 'item.file' },
      'item get': { path: 'item.get' },
      'item list': { path: 'item.list' },
      'item send': { path: 'item.send' },
      'item types': { path: 'item.types' },
      'item why': { path: 'item.why' },
      'run cancel': { path: 'run.cancel' },
      'run retry': { path: 'run.retry' },
      'try file': { path: 'try.file' },
      'try get': { path: 'try.get' },
      'versions put': { path: 'versions.put' },
    },
    skipped: [{ path: 'item.watch', reason: 'event-iterator' }],
  });
});

test.each([
  'build',
  'check',
  'history.pull',
  'deployment.plan',
  'draft.put',
  'draft.list',
  'try.file',
  'item.why',
  'item.file',
  'item.send',
  'item.get',
  'item.list',
  'item.edit',
  'item.close',
  'item.types',
  'item.watch',
  'run.retry',
  'run.cancel',
  'versions.put',
  'auth.passkey.enroll',
  'auth.client.add',
  'auth.client.list',
  'auth.client.remove',
  'auth.grant.list',
  'auth.grant.remove',
])('it declares call_refused on the procedure %s', (name) => {
  const procedure = getProcedureContractOrThrow(contract, name.split('.'));

  expect(procedure['~orpc'].errorMap).toContainKey('call_refused');
});

test.each(
  Object.keys(procedures).flatMap((name) => {
    const procedure = getProcedureContractOrThrow(contract, name.split('.'));

    return Object.keys(findErrorMap(procedure)).map((code) => [name, code] as const);
  }),
)(
  'it keeps the error %s answers with %s declared, with a default next and family, when thrown with no data',
  async (name, code) => {
    const procedure = getProcedureContractOrThrow(contract, name.split('.'));

    const reconciled = await reconcileORPCError(
      findErrorMap(procedure),
      new ORPCError(code, { message: 'm' }),
    );

    const data: unknown = reconciled.data;

    expect({ defined: reconciled.defined, data }).toStrictEqual({
      defined: true,
      data: { next: expect.stringMatching(/^boxxy /u), family: expect.any(String) },
    });
  },
);

test('it answers a draft put past the server limit with the command that lists the drafts', async () => {
  const procedure = getProcedureContractOrThrow(contract, ['draft', 'put']);

  const reconciled = await reconcileORPCError(
    findErrorMap(procedure),
    new ORPCError('draft_limit_reached', { message: 'm' }),
  );

  const data: unknown = reconciled.data;

  expect({ defined: reconciled.defined, data }).toStrictEqual({
    defined: true,
    data: { next: 'boxxy draft list', family: 'refused' },
  });
});

test.each([
  ['item.file', { type: 'idea', key: 'idea/login-loop', fields: {} }],
  ['item.send', { item: '', message: 'goAhead', value: null }],
  ['deployment.plan', { files: {}, sample: -1 }],
  ['run.retry', { item: 'item-412' }],
  ['item.watch', { awaiting: false }],
  ['item.watch', {}],
  ['item.watch', { awaiting: true, ended: true }],
  ['item.watch', { awaiting: true, since: 3 }],
  ['item.watch', { ended: true, since: -1 }],
  ['auth.client.add', { name: 'Notes app', redirectURIs: [] }],
  ['auth.client.add', { name: '', redirectURIs: ['https://notes.example/callback'] }],
  ['auth.client.remove', { client: '' }],
])('it refuses an input to %s that breaks its schema', async (name, input) => {
  const procedure = getProcedureContractOrThrow(contract, name.split('.'));
  const [schema] = procedure['~orpc'].inputSchemas ?? [];

  const result = await schema?.['~standard'].validate(input);

  expect(result).toStrictEqual({
    issues: expect.toBeArrayOfSize(1),
  });
});

test.each([
  { way: 'only a draft', input: { draft: 'd_7c1e' } },
  { way: 'a new item with no fields', input: { draft: 'd_7c1e', type: 'bug', title: 'Retry' } },
  { way: 'a copy with no at', input: { draft: 'd_7c1e', from: 'item-412' } },
  { way: 'a body on a copy', input: { draft: 'd_7c1e', from: 'item-412', at: 'b/1', body: '' } },
  {
    way: 'a type sent as undefined on a copy',
    input: { draft: 'd_7c1e', from: 'item-412', at: 'b/1', type: undefined },
  },
  {
    way: 'a new item and a from',
    input: { draft: 'd_7c1e', type: 'bug', title: 'Retry', fields: {}, from: 'item-412' },
  },
  {
    way: 'a new item and an at',
    input: { draft: 'd_7c1e', type: 'bug', title: 'Retry', fields: {}, at: 'b/1' },
  },
  {
    way: 'a new item and a from sent as undefined',
    input: { draft: 'd_7c1e', type: 'bug', title: 'Retry', fields: {}, from: undefined },
  },
  {
    way: 'both forms',
    input: {
      draft: 'd_7c1e',
      type: 'bug',
      title: 'Retry',
      fields: {},
      from: 'item-412',
      at: 'b/1',
    },
  },
])('it refuses a try.file input with $way, and names the parameters of each form', async (row) => {
  const procedure = getProcedureContractOrThrow(contract, ['try', 'file']);
  const [schema] = procedure['~orpc'].inputSchemas ?? [];

  const result = await schema?.['~standard'].validate(row.input);

  expect(result?.issues?.map((issue) => [issue.path, issue.message])).toStrictEqual([
    [
      [],
      'Pass draft with either type, title and fields, and body if you like, to file a new item, or from and at to copy a past item. Pass no parameter from the other form.',
    ],
  ]);
});

test('it names the parameters of each form beside a field error in a try.file input that mixes them', async () => {
  const procedure = getProcedureContractOrThrow(contract, ['try', 'file']);
  const [schema] = procedure['~orpc'].inputSchemas ?? [];

  const result = await schema?.['~standard'].validate({
    draft: 'd_7c1e',
    from: 'item-412',
    at: 'b/1',
    type: 42,
  });

  expect(result?.issues?.map((issue) => [issue.path, issue.message])).toStrictEqual([
    [['type'], 'Invalid input: expected string, received number'],
    [
      [],
      'Pass draft with either type, title and fields, and body if you like, to file a new item, or from and at to copy a past item. Pass no parameter from the other form.',
    ],
  ]);
});

test.each([
  [
    'history.pull',
    {
      item: {
        key: 'item-412',
        type: 'bug',
        title: 'Retry the upload',
        body: 'The upload stops at 2 MB.',
        fields: { repo: 'acme/web' },
      },
      entries: [{ kind: 'filed', sequence: 1 }],
    },
  ],
  [
    'check',
    {
      version: 'b3a9',
      faults: [],
      bindings: [{ flow: 'build', report: 'landed', reporter: 'chat-message' }],
    },
  ],
  [
    'deployment.plan',
    {
      version: 'b3a9',
      evaluated: { open: 3104, ended: 200 },
      changed: [
        { item: 'item-388', wanted: { before: ['review/2'], after: ['review/2', 'verify/2'] } },
      ],
      verdicts: [
        {
          item: 'item-120',
          before: { kind: 'hold', reason: 'blocked', key: null },
          after: { kind: 'end', reason: 'declined' },
        },
      ],
      unread: [{ item: 'item-391', key: 'lint/1' }],
      inputs: [{ item: 'item-402', key: 'build/2', paths: ['testPlan'] }],
      faults: [],
    },
  ],
  ['draft.put', { draft: 'd_7c1e', version: 'b3a9', expiresAt: '2026-03-03T10:15:00Z' }],
  [
    'draft.list',
    { drafts: [{ draft: 'd_7c1e', version: 'b3a9', expiresAt: '2026-03-03T10:15:00Z' }] },
  ],
  ['try.file', { try: 't_91c2', item: 'try/t_91c2' }],
  [
    'item.why',
    {
      version: 'b3a9',
      flow: 'build',
      trigger: 91_822,
      reads: ['design', 'build/1', 'review/1', 'verify/1'],
      verdict: { kind: 'waiting' },
      awaits: [],
      wanted: [
        {
          key: 'verify/1',
          state: 'wanted',
          pool: 'rest',
          ahead: 4,
          limits: [{ name: 'agent-sessions', max: 7, held: 7 }],
          returned: 'not-now',
          returnedDetail: 'the host is down',
          pausedUntil: '2026-03-03T10:15:00Z',
        },
      ],
      faults: [],
    },
  ],
  [
    'item.why',
    {
      version: 'b3a9',
      flow: 'build',
      trigger: 91_823,
      reads: ['design'],
      verdict: { kind: 'hold', reason: 'flow fault', key: null },
      awaits: [],
      wanted: [],
      faults: [{ kind: 'timed-out', message: 'the route passed the 100 ms limit' }],
    },
  ],
  ['item.file', { item: 'item-412', filed: true }],
  [
    'item.types',
    {
      version: '9f2c',
      types: [
        {
          name: 'idea',
          flow: 'idea',
          fields: {
            type: 'object',
            properties: { repo: { type: 'string' } },
            required: ['repo'],
          },
        },
        { name: 'bug', flow: null, fields: { type: 'object', properties: {} } },
      ],
    },
  ],
  ['item.send', { item: 'item-388', message: 'goAhead', sequence: 4411 }],
  ['auth.passkey.enroll', { token: 'tok_91', link: 'https://boxxy.example/enroll?token=tok_91' }],
  ['auth.grant.remove', { revoked: false }],
])('it passes a designed output of %s through unchanged', async (name, output) => {
  const procedure = getProcedureContractOrThrow(contract, name.split('.'));
  const [schema] = procedure['~orpc'].outputSchemas ?? [];

  const result = await schema?.['~standard'].validate(output);

  expect(result).toStrictEqual({ value: output });
});

test.each([
  [
    'waiting',
    {
      kind: 'waiting',
      item: 'memo-1',
      message: 'approve',
      report: { key: 'approval/1', name: 'approvalNeeded', value: { text: 'Ship it?' } },
    },
  ],
  ['waiting', { kind: 'waiting', item: 'memo-1', message: 'approve', report: null }],
  ['stopped', { kind: 'stopped', item: 'memo-1', message: 'approve' }],
])('it streams a designed %s event of item.watch through unchanged', async (_kind, event) => {
  const [schema] =
    getAsyncIteratorObjectSchemasDetails(contract.item.watch['~orpc'].outputSchemas)
      ?.yieldSchemas ?? [];

  const result = await schema?.['~standard'].validate(event);

  expect(result).toStrictEqual({ value: event });
});

test("it hands item.send's value on as it came, an own __proto__ key and all", async () => {
  const procedure = getProcedureContractOrThrow(contract, ['item', 'send']);
  const [schema] = procedure['~orpc'].inputSchemas ?? [];
  const value: unknown = JSON.parse('{"__proto__":true,"choice":"skip"}');

  const result = await schema?.['~standard'].validate({
    item: 'item-412',
    message: 'goAhead',
    value,
  });

  const passed = z.object({ value: z.object({ value: z.unknown() }) }).parse(result);

  expect(passed.value.value).toBe(value);
});

test.each([
  ['a URL', new URL('https://boxxy.example')],
  ['a map', new Map([['choice', 'skip']])],
])("it refuses %s as item.send's value", async (_kind, value) => {
  const procedure = getProcedureContractOrThrow(contract, ['item', 'send']);
  const [schema] = procedure['~orpc'].inputSchemas ?? [];

  const result = await schema?.['~standard'].validate({
    item: 'item-412',
    message: 'goAhead',
    value,
  });

  expect(result).toStrictEqual({ issues: expect.toBeArrayOfSize(1) });
});

test('it names the tool an MCP caller calls next for each declared error, or null when none helps', () => {
  const tools = Object.fromEntries(
    Object.keys(declaredErrors).map((code) => [code, findDeclaredErrorTool(code)]),
  );

  expect(tools).toStrictEqual({
    call_refused: null,
    item_not_found: 'boxxy_item_list',
    item_ended: 'boxxy_item_list',
    fields_refused: 'boxxy_item_types',
    item_type_unknown: 'boxxy_item_types',
    message_unknown: 'boxxy_item_why',
    message_refused: 'boxxy_item_why',
    run_not_found: 'boxxy_item_why',
    key_not_used_up: 'boxxy_item_why',
    build_failed: null,
    draft_refused: 'boxxy_draft_put',
    draft_limit_reached: 'boxxy_draft_list',
    draft_not_found: 'boxxy_draft_list',
    try_key_not_wanted: 'boxxy_history_pull',
    try_key_continues: 'boxxy_try_file',
    auth_not_configured: null,
    client_name_taken: null,
    client_refused: null,
    door_token_refused: null,
    owner_only: null,
    version_refused: 'boxxy_draft_put',
  });
});

test('it names no tool for a code that no procedure declares', () => {
  expect(findDeclaredErrorTool('toString')).toBeUndefined();
});
