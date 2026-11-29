import { expect, test } from 'bun:test';
import { brandSchemas } from '@boxxy/model';
import { buildMockAtcSessionRead } from './test-utils/build-mock-atc-session-read.ts';
import { toSessionReading } from './to-session-reading.ts';

test('it reads a running agent process as a running session with its times and caller', () => {
  const read = buildMockAtcSessionRead({
    lastActivityAt: 2_000_000,
    session: { lastAttachedAt: 1_500_000 },
  });

  expect(toSessionReading(read)).toStrictEqual({
    kind: 'running',
    atcSession: brandSchemas.atcSessionId.parse('s1-mock'),
    agentSession: brandSchemas.agentSessionId.parse('agent-mock'),
    caller: { issuer: 'https://broker.test', subject: 'imp-id-mock' },
    attention: 'working',
    lastActivityAt: brandSchemas.instant.parse(2_000_000),
    lastOwnerAt: brandSchemas.instant.parse(1_500_000),
    usageLimitResetsAt: null,
  });
});

test.each([
  ['working', 'working'],
  ['blocked', 'needs-input'],
  ['error', 'needs-input'],
  ['done', 'turn-ended'],
  ['idle', 'turn-ended'],
] as const)('it reads the atc state %s of a running process as %s', (state, attention) => {
  const read = buildMockAtcSessionRead({ session: { state } });

  expect(toSessionReading(read)).toStrictEqual({
    kind: 'running',
    atcSession: brandSchemas.atcSessionId.parse('s1-mock'),
    agentSession: brandSchemas.agentSessionId.parse('agent-mock'),
    caller: { issuer: 'https://broker.test', subject: 'imp-id-mock' },
    attention,
    lastActivityAt: brandSchemas.instant.parse(1_000_000),
    lastOwnerAt: brandSchemas.instant.parse(1_000_000),
    usageLimitResetsAt: null,
  });
});

test('it takes the owner attach as the last activity when it is later than the last event', () => {
  const read = buildMockAtcSessionRead({
    lastActivityAt: 1_200_000,
    session: { lastAttachedAt: 1_800_000 },
  });

  expect(toSessionReading(read)).toStrictEqual({
    kind: 'running',
    atcSession: brandSchemas.atcSessionId.parse('s1-mock'),
    agentSession: brandSchemas.agentSessionId.parse('agent-mock'),
    caller: { issuer: 'https://broker.test', subject: 'imp-id-mock' },
    attention: 'working',
    lastActivityAt: brandSchemas.instant.parse(1_800_000),
    lastOwnerAt: brandSchemas.instant.parse(1_800_000),
    usageLimitResetsAt: null,
  });
});

test('it reads no usage limit while atc reports none', () => {
  const read = buildMockAtcSessionRead();

  expect(toSessionReading(read)).toStrictEqual({
    kind: 'running',
    atcSession: brandSchemas.atcSessionId.parse('s1-mock'),
    agentSession: brandSchemas.agentSessionId.parse('agent-mock'),
    caller: { issuer: 'https://broker.test', subject: 'imp-id-mock' },
    attention: 'working',
    lastActivityAt: brandSchemas.instant.parse(1_000_000),
    lastOwnerAt: brandSchemas.instant.parse(1_000_000),
    usageLimitResetsAt: null,
  });
});

test('it reads a session with no host and no agent session with both null', () => {
  const read = buildMockAtcSessionRead();
  const { host: _, agentSessionID: __, ...session } = read.session;

  expect(toSessionReading({ ...read, session })).toStrictEqual({
    kind: 'running',
    atcSession: brandSchemas.atcSessionId.parse('s1-mock'),
    agentSession: null,
    caller: null,
    attention: 'working',
    lastActivityAt: brandSchemas.instant.parse(1_000_000),
    lastOwnerAt: brandSchemas.instant.parse(1_000_000),
    usageLimitResetsAt: null,
  });
});

test.each([
  ['sleep', true],
  ['stop', true],
  ['run', false],
] as const)(
  'it reads a suspended process with the desired state %s as asked: %s',
  (desired, asked) => {
    const read = buildMockAtcSessionRead({
      session: { state: 'exited', lifecycle: { harness: 'suspended', desired } },
    });

    expect(toSessionReading(read)).toStrictEqual({
      kind: 'suspended',
      atcSession: brandSchemas.atcSessionId.parse('s1-mock'),
      agentSession: brandSchemas.agentSessionId.parse('agent-mock'),
      asked,
    });
  },
);

test('it reads an exited process as ended', () => {
  const read = buildMockAtcSessionRead({
    session: { state: 'exited', lifecycle: { harness: 'exited', desired: 'stop' } },
  });

  expect(toSessionReading(read)).toStrictEqual({
    kind: 'ended',
    atcSession: brandSchemas.atcSessionId.parse('s1-mock'),
    agentSession: brandSchemas.agentSessionId.parse('agent-mock'),
    exitDetail: null,
  });
});

test.each([
  ['keeps the last message of an exited session', 'killed', 'killed'],
  ['reads an empty last message as none', '', null],
  ['keeps a last message of 200 characters whole', 'a'.repeat(200), 'a'.repeat(200)],
  [
    'cuts a last message of 201 characters to 200 with an ellipsis',
    'a'.repeat(201),
    `${'a'.repeat(199)}…`,
  ],
])('it %s as the exit detail', (_name, lastMsg, expected) => {
  const read = buildMockAtcSessionRead({
    session: { state: 'exited', lifecycle: { harness: 'exited', desired: 'stop' }, lastMsg },
  });

  expect(toSessionReading(read)).toStrictEqual({
    kind: 'ended',
    atcSession: brandSchemas.atcSessionId.parse('s1-mock'),
    agentSession: brandSchemas.agentSessionId.parse('agent-mock'),
    exitDetail: expected,
  });
});
