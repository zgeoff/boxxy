import { expect, test } from 'bun:test';
import { atcToolResults } from './atc-tool-results.ts';

test('#atc_session_spawn reads a session that carries no lifecycle and no attach time', () => {
  const parsed = atcToolResults.atc_session_spawn.safeParse({
    id: 's1-fake',
    name: 'boxxy/attempt-1',
    createdAt: 1000,
    state: 'working',
  });

  expect(parsed).toStrictEqual({
    success: true,
    data: { id: 's1-fake', name: 'boxxy/attempt-1', createdAt: 1000, state: 'working' },
  });
});

test.each([
  ['lifecycle', { lastAttachedAt: 1000 }],
  ['lastAttachedAt', { lifecycle: { desired: 'run', harness: 'running' } }],
])('#atc_session_get refuses a read that lacks %s', (_field, fields) => {
  const parsed = atcToolResults.atc_session_get.safeParse({
    session: {
      id: 's1-fake',
      name: 'boxxy/attempt-1',
      createdAt: 1000,
      state: 'working',
      ...fields,
    },
    lastActivityAt: 1000,
  });

  expect(parsed.success).toBeFalse();
});

test('#atc_session_get refuses a lifecycle value atc has not declared', () => {
  const parsed = atcToolResults.atc_session_get.safeParse({
    session: {
      id: 's1-fake',
      name: 'boxxy/attempt-1',
      createdAt: 1000,
      state: 'working',
      lastAttachedAt: 1000,
      lifecycle: { desired: 'run', harness: 'hibernating' },
    },
    lastActivityAt: 1000,
  });

  expect(parsed.success).toBeFalse();
});

test('#atc_sessions_list reads a working and an idle session', () => {
  const parsed = atcToolResults.atc_sessions_list.safeParse({
    sessions: [
      { id: 's1-fake', name: 'boxxy/attempt-1', createdAt: 1000, state: 'working' },
      { id: 's2-fake', name: 'boxxy/attempt-2', createdAt: 1000, state: 'idle' },
    ],
  });

  expect(parsed.success).toBeTrue();
});

test('#atc_session_spawn refuses a state atc 8 listed and atc 9 dropped', () => {
  const parsed = atcToolResults.atc_session_spawn.safeParse({
    id: 's1-fake',
    name: 'boxxy/attempt-1',
    createdAt: 1000,
    state: 'needs_you',
  });

  expect(parsed.success).toBeFalse();
});
