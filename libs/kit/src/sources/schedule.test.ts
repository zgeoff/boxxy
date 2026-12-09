import { expect, test } from 'bun:test';
import { schedule } from './schedule.ts';

test('it returns a schedule trigger with its cron and its timezone', () => {
  expect(schedule('0 9 * * 1', { timezone: 'Europe/London' })).toStrictEqual({
    kind: 'schedule',
    cron: '0 9 * * 1',
    timezone: 'Europe/London',
  });
});
