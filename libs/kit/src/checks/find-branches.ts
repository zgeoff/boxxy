import { isDeepEqual } from './is-deep-equal.ts';
import { findTypes, findValues } from './is-value-narrowed.ts';
import type { JsonSchema, SchemaInput } from './types.ts';

// A union's branches, each with the keywords beside the union. Null for an exclusive union whose
// branches can overlap, which refuses a value that two branches take. `resolve` follows a branch's
// `$ref` for the overlap test; the branches come back unresolved.
export function findBranches(
  schema: JsonSchema,
  resolve: (branch: SchemaInput) => SchemaInput,
): readonly JsonSchema[] | null {
  const { anyOf, oneOf, ...rest } = schema;

  if (anyOf !== undefined) {
    return anyOf.map((branch) => toMergedBranch(rest, branch));
  }

  if (oneOf === undefined) {
    return [schema];
  }

  const branches = oneOf.map((branch) => toMergedBranch(rest, branch));
  const resolved = oneOf.map((branch) => toMergedBranch(rest, resolve(branch)));

  return isDisjoint(resolved) ? branches : null;
}

// A branch with nothing beside the union stays the same object, so a recursive `$ref` in it still
// meets itself again.
function toMergedBranch(rest: JsonSchema, branch: SchemaInput): JsonSchema {
  if (typeof branch === 'boolean') {
    return branch ? rest : { ...rest, not: {} };
  }

  return Object.keys(rest).length === 0 ? branch : { ...rest, ...branch };
}

function isDisjoint(branches: readonly JsonSchema[]): boolean {
  return isTypeDisjoint(branches) || isTagDisjoint(branches);
}

function isTypeDisjoint(branches: readonly JsonSchema[]): boolean {
  const types = branches.map((branch) => findTypes(branch));

  if (types.some((list) => list === null)) {
    return false;
  }

  const seen = types.flatMap((list) => toWidenedTypes(list ?? []));

  return new Set(seen).size === seen.length;
}

// an integer is a number, so a branch of each overlaps
function toWidenedTypes(types: readonly string[]): readonly string[] {
  return [...new Set(types.map((type) => (type === 'integer' ? 'number' : type)))];
}

// A tagged union: every branch requires one field with its own fixed values.
function isTagDisjoint(branches: readonly JsonSchema[]): boolean {
  const [first] = branches;

  if (first === undefined) {
    return true;
  }

  return (first.required ?? []).some((tag) => {
    const values = branches.map((branch) => {
      const property = branch.properties?.[tag];

      return branch.required?.includes(tag) === true && typeof property === 'object'
        ? findTagValues(property)
        : null;
    });

    const all = values.flatMap((list) => list ?? []);

    return (
      values.every((list) => list !== null) &&
      all.every((value, index) => all.findIndex((other) => isDeepEqual(other, value)) === index)
    );
  });
}

// The fixed values a tag field takes: its const or enum, or the values of each branch of a union
// of them, such as `z.union([z.literal('c'), z.literal('d')])`.
export function findTagValues(schema: JsonSchema): readonly unknown[] | null {
  const own = findValues(schema);

  if (own !== null) {
    return own;
  }

  const branches = schema.anyOf ?? schema.oneOf;

  if (branches === undefined) {
    return null;
  }

  const lists = branches.map((branch) =>
    typeof branch === 'boolean' ? null : findTagValues(branch),
  );

  return lists.every((list) => list !== null) ? lists.flat() : null;
}
