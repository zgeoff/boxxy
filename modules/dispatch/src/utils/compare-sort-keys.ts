import type { SortKey } from '@boxxy/kit';

// Ascending, element by element, with null last. A key that ends first sorts first. Two values of
// different types sort false and true, then numbers, then text.
export function compareSortKeys(left: SortKey, right: SortKey): number {
  for (let index = 0; index < Math.min(left.length, right.length); index += 1) {
    const order = compareValues(left[index] ?? null, right[index] ?? null);

    if (order !== 0) {
      return order;
    }
  }

  return left.length - right.length;
}

type SortValue = SortKey[number];

function compareValues(left: SortValue, right: SortValue): number {
  if (left === right) {
    return 0;
  }

  if (left === null || right === null) {
    return left === null ? 1 : -1;
  }

  if (typeof left !== typeof right) {
    return rankType(left) - rankType(right);
  }

  return left < right ? -1 : 1;
}

function rankType(value: string | number | boolean): number {
  return ['boolean', 'number', 'string'].indexOf(typeof value);
}
