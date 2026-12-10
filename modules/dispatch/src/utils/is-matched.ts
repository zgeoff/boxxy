import type { Match } from '@boxxy/kit';
import type { FieldBag } from '../types.ts';

// A match names kit objects, and the bag holds their names. Each key the match sets must hold, and
// a key that lists several values holds when the bag's field is any of them.
export function isMatched(match: Match, bag: FieldBag): boolean {
  return (
    isNamed(match.step, bag['step']) &&
    isNamed(match.recipe, bag['recipe']) &&
    isNamed(match.worker, bag['worker']) &&
    isNamed(match.type, bag['type']) &&
    (match.version === undefined || match.version === bag['version']) &&
    Object.entries(match.item ?? {}).every(([field, values]) =>
      toList(values).some((value) => String(value) === bag[field]),
    )
  );
}

function isNamed(
  objects: { readonly name: string } | readonly { readonly name: string }[] | undefined,
  name: string | undefined,
): boolean {
  return objects === undefined || toList(objects).some((object) => object.name === name);
}

function toList<T>(value: T | readonly T[]): readonly T[] {
  return isList(value) ? value : [value];
}

function isList<T>(value: T | readonly T[]): value is readonly T[] {
  return Array.isArray(value);
}
