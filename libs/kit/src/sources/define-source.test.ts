import { expect, expectTypeOf, test } from 'bun:test';
import { z } from 'zod';
import type { AnySource, Fired, ScheduleTrigger } from '../types.ts';
import { defineSource } from './define-source.ts';
import { schedule } from './schedule.ts';

test('it returns the source it is given', () => {
  const declaration = {
    name: 'weekly-article',
    on: schedule('0 9 * * 1', { timezone: 'Europe/London' }),
    file: (fired: Fired<ScheduleTrigger>) => [
      { key: `article/${fired.at}`, type: 'article', title: 'This week', fields: {} },
    ],
  };

  expect(defineSource(declaration)).toBe(declaration);
});

test('it types the firing of an event source by the payload schema of its event', () => {
  const source = defineSource({
    name: 'bug-reported',
    on: { kind: 'event', name: 'bug-reported', payload: z.object({ repo: z.string() }) },
    file: (fired) => [{ key: `bug/${fired.payload.repo}`, type: 'bug', title: 'Bug', fields: {} }],
  });

  expectTypeOf<Parameters<typeof source.file>[0]>().toEqualTypeOf<{
    readonly at: string;
    readonly live: readonly string[];
    readonly payload: { repo: string };
  }>();
});

test('it types the firing of a schedule source as its time alone', () => {
  const source = defineSource({
    name: 'weekly-article',
    on: schedule('0 9 * * 1', { timezone: 'Europe/London' }),
    file: (fired) => [{ key: `article/${fired.at}`, type: 'article', title: 'Week', fields: {} }],
  });

  expectTypeOf<Parameters<typeof source.file>[0]>().toEqualTypeOf<{
    readonly at: string;
    readonly live: readonly string[];
  }>();
});

test('it takes no firing for a source of any trigger', () => {
  const weekly = defineSource({
    name: 'weekly-article',
    on: schedule('0 9 * * 1', { timezone: 'Europe/London' }),
    file: (fired) => [{ key: `article/${fired.at}`, type: 'article', title: 'Week', fields: {} }],
  });

  const reported = defineSource({
    name: 'bug-reported',
    on: { kind: 'event', name: 'bug-reported', payload: z.object({ repo: z.string() }) },
    file: (fired) => [{ key: `bug/${fired.payload.repo}`, type: 'bug', title: 'Bug', fields: {} }],
  });

  expectTypeOf(weekly).toExtend<AnySource>();
  expectTypeOf(reported).toExtend<AnySource>();
  expectTypeOf<Parameters<AnySource['file']>[0]>().toBeNever();
});
