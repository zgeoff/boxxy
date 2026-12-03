import { expect, test } from 'bun:test';
import { brandSchemas } from '@boxxy/model';
import { createCapacityBackoff } from './create-capacity-backoff.ts';

test('it lists a held pool until the end of its hold', () => {
  const backoff = createCapacityBackoff();
  const pool = brandSchemas.poolName.parse('build');

  backoff.hold(pool, brandSchemas.instant.parse(5000));

  expect([
    backoff.listHeld(brandSchemas.instant.parse(4999)),
    backoff.listHeld(brandSchemas.instant.parse(5000)),
  ]).toStrictEqual([[pool], []]);
});

test('it keeps the later end when a pool is held twice', () => {
  const backoff = createCapacityBackoff();
  const pool = brandSchemas.poolName.parse('build');

  backoff.hold(pool, brandSchemas.instant.parse(9000));
  backoff.hold(pool, brandSchemas.instant.parse(5000));

  expect(backoff.listHeld(brandSchemas.instant.parse(6000))).toStrictEqual([pool]);
});

test('it lists only the pools whose hold has not ended', () => {
  const backoff = createCapacityBackoff();
  const build = brandSchemas.poolName.parse('build');
  const review = brandSchemas.poolName.parse('review');

  backoff.hold(build, brandSchemas.instant.parse(3000));
  backoff.hold(review, brandSchemas.instant.parse(8000));

  expect(backoff.listHeld(brandSchemas.instant.parse(4000))).toStrictEqual([review]);
});

test('it counts the refusals of a pool in a row from the time of the first', () => {
  const backoff = createCapacityBackoff();
  const pool = brandSchemas.poolName.parse('build');

  const streaks = [1000, 6000, 16_000].map((at) =>
    backoff.noteHostRefusal(pool, brandSchemas.instant.parse(at)),
  );

  expect(streaks).toStrictEqual([
    { count: 1, since: brandSchemas.instant.parse(1000) },
    { count: 2, since: brandSchemas.instant.parse(1000) },
    { count: 3, since: brandSchemas.instant.parse(1000) },
  ]);
});

test('it counts the refusals of each pool apart', () => {
  const backoff = createCapacityBackoff();
  const build = brandSchemas.poolName.parse('build');
  const review = brandSchemas.poolName.parse('review');

  backoff.noteHostRefusal(build, brandSchemas.instant.parse(1000));

  const streak = backoff.noteHostRefusal(review, brandSchemas.instant.parse(2000));

  expect(streak).toStrictEqual({ count: 1, since: brandSchemas.instant.parse(2000) });
});

test('it starts the streak of a pool over after the refusals are cleared', () => {
  const backoff = createCapacityBackoff();
  const pool = brandSchemas.poolName.parse('build');

  backoff.noteHostRefusal(pool, brandSchemas.instant.parse(1000));
  backoff.clearHostRefusals(pool);

  const streak = backoff.noteHostRefusal(pool, brandSchemas.instant.parse(9000));

  expect(streak).toStrictEqual({ count: 1, since: brandSchemas.instant.parse(9000) });
});
