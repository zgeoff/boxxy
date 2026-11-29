import { expect, test } from 'bun:test';
import { buildMockItemDetailRows } from './build-mock-item-detail-rows.ts';

test('it builds the rows of a ready item with nothing stored for it', () => {
  const built = buildMockItemDetailRows();

  expect([built.item.derived, built.item.levers, built.attempts, built.notes]).toStrictEqual([
    { state: 'ready' },
    [],
    [],
    [],
  ]);
});

test('it applies the item fields and the other rows on top of the defaults', () => {
  const built = buildMockItemDetailRows({ item: { title: 'Follow the theme' }, notes: [] });

  expect(built.item.title).toBe('Follow the theme');
});
