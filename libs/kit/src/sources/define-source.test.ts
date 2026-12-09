import { expect, test } from 'bun:test';
import { z } from 'zod';
import type { Fired, ScheduleTrigger } from '../types.ts';
import { defineSource } from './define-source.ts';
import { schedule } from './schedule.ts';

test('it returns the source it is given', () => {
  const declaration = {
    name: 'weekly-article',
    on: schedule('0 9 * * 1', { timezone: 'Europe/London' }),
    file: (fired: Fired<ScheduleTrigger>) => [
      { key: `article/${fired.firedAt}`, type: 'article', title: 'This week', fields: {} },
    ],
  };

  expect(defineSource(declaration)).toBe(declaration);
});

test('it files from an event source by the payload of the event', () => {
  const source = defineSource({
    name: 'bug-reported',
    on: { kind: 'event', name: 'bug-reported', payload: z.object({ repo: z.string() }) },
    file: (fired) => [
      {
        key: `bug/${fired.payload.repo}`,
        type: 'bug',
        title: 'Bug',
        fields: { repo: fired.payload.repo },
      },
    ],
  });

  expect(
    source.file({ firedAt: '2026-12-07T09:00:00Z', payload: { repo: 'acme/web' } }),
  ).toStrictEqual([
    { key: 'bug/acme/web', type: 'bug', title: 'Bug', fields: { repo: 'acme/web' } },
  ]);
});
