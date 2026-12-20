import { annotationKeys } from './constants.ts';
import { findBranches, findTagValues } from './find-branches.ts';
import { isDeepEqual } from './is-deep-equal.ts';
import { isValueNarrowed } from './is-value-narrowed.ts';
import type { JsonSchema, SchemaInput } from './types.ts';

// grows: every value `before` takes still parses, and a new field is optional with no default.
// accepts: every value `before` takes parses; `after` may drop fields, and `before` with no
// constraint at all, such as an output zod can't write as JSON Schema, takes nothing for granted.
type CompareMode = 'grows' | 'accepts';

export interface Narrowing {
  // Dot-separated field names. `[]` marks an array's items, `[0]` a tuple's first element, and `*`
  // the fields an object holds beyond its named ones, such as a record's values. Empty for the
  // whole schema.
  readonly path: string;

  // required: a field that `after` adds, which `before` never held
  readonly change: 'narrowed' | 'required';
}

interface Comparison {
  readonly beforeRoot: JsonSchema;
  readonly afterRoot: JsonSchema;
  readonly mode: CompareMode;

  // the pairs under comparison, so a recursive `$ref` compares each pair once
  readonly open: Map<SchemaInput, Set<SchemaInput>>;
}

// Fails closed: a keyword the comparison doesn't model narrows unless `before` holds the same value.
export function collectNarrowings(
  before: SchemaInput,
  after: SchemaInput,
  mode: CompareMode,
): readonly Narrowing[] {
  const compare: Comparison = {
    beforeRoot: toSchema(before),
    afterRoot: toSchema(after),
    mode,
    open: new Map(),
  };

  if (isDeepEqual(before, after)) {
    return [];
  }

  return toUnique(collectAt(before, after, '', compare));
}

function toSchema(schema: SchemaInput): JsonSchema {
  return typeof schema === 'boolean' ? {} : schema;
}

function toUnique(found: readonly Narrowing[]): readonly Narrowing[] {
  return found.filter(
    (narrowing, index) =>
      found.findIndex(
        (other) => other.path === narrowing.path && other.change === narrowing.change,
      ) === index,
  );
}

function collectAt(
  beforeInput: SchemaInput,
  afterInput: SchemaInput,
  path: string,
  compare: Comparison,
): readonly Narrowing[] {
  const before = resolveRef(beforeInput, compare.beforeRoot);
  const after = resolveRef(afterInput, compare.afterRoot);

  if (before.schema === false) {
    return [];
  }

  if (after.schema === false || after.isUnresolved) {
    return [{ path, change: 'narrowed' }];
  }

  const opened = compare.open.get(before.key) ?? new Set();

  if (opened.has(after.key)) {
    return [];
  }

  opened.add(after.key);
  compare.open.set(before.key, opened);

  const found = collectSchemaNarrowings(
    toSchema(before.schema),
    toSchema(after.schema),
    path,
    compare,
  );

  opened.delete(after.key);

  return found;
}

interface Resolved {
  readonly schema: SchemaInput;

  // the reference's target, before the keywords beside the reference merge in, so a recursive
  // reference meets the same key again
  readonly key: SchemaInput;
  readonly isUnresolved: boolean;
}

function resolveRef(schema: SchemaInput, root: JsonSchema): Resolved {
  if (typeof schema === 'boolean' || typeof schema.$ref !== 'string') {
    return { schema, key: schema, isUnresolved: false };
  }

  const { $ref: ref, ...rest } = schema;
  const target = findRefTarget(ref, root);

  if (target === undefined) {
    return { schema, key: schema, isUnresolved: true };
  }

  if (Object.keys(rest).length === 0 || typeof target === 'boolean') {
    return { schema: target, key: target, isUnresolved: false };
  }

  return { schema: { ...target, ...rest }, key: target, isUnresolved: false };
}

const defsPrefix = '#/$defs/';

function findRefTarget(ref: string, root: JsonSchema): SchemaInput | undefined {
  if (ref === '#') {
    return root;
  }

  if (!ref.startsWith(defsPrefix) || root.$defs === undefined) {
    return undefined;
  }

  const name = ref.slice(defsPrefix.length);

  return Object.hasOwn(root.$defs, name) ? root.$defs[name] : undefined;
}

function collectSchemaNarrowings(
  before: JsonSchema,
  after: JsonSchema,
  path: string,
  compare: Comparison,
): readonly Narrowing[] {
  if (!hasRef(before) && !hasRef(after) && isDeepEqual(before, after)) {
    return [];
  }

  if (compare.mode === 'accepts' && isUnconstrained(before)) {
    return [];
  }

  const afterBranches = findBranches(
    after,
    (branch) => resolveRef(branch, compare.afterRoot).schema,
  );

  if (afterBranches === null) {
    return [{ path, change: 'narrowed' }];
  }

  const beforeBranches = findBranches(
    before,
    (branch) => resolveRef(branch, compare.beforeRoot).schema,
  ) ?? [before];

  const [onlyBefore] = beforeBranches;
  const [onlyAfter] = afterBranches;

  // a union of one branch is its branch, so the branch is compared in its place
  if (
    beforeBranches.length === 1 &&
    afterBranches.length === 1 &&
    onlyBefore !== undefined &&
    onlyAfter !== undefined &&
    (onlyBefore !== before || onlyAfter !== after)
  ) {
    return collectAt(onlyBefore, onlyAfter, path, compare);
  }

  if (beforeBranches.length > 1 || afterBranches.length > 1) {
    const tag = findTag(afterBranches);

    return beforeBranches
      .flatMap((branch) => toValueBranches(branch, tag))
      .flatMap((branch) => collectBranchNarrowings(branch, afterBranches, path, compare));
  }

  const own: readonly Narrowing[] = isValueNarrowed(before, after)
    ? [{ path, change: 'narrowed' }]
    : [];

  return [
    ...own,
    ...collectProperties(before, after, path, compare),
    ...collectItems(before, after, path, compare),
  ];
}

function hasRef(schema: unknown): boolean {
  if (Array.isArray(schema)) {
    return schema.some((entry) => hasRef(entry));
  }

  if (typeof schema !== 'object' || schema === null) {
    return false;
  }

  return Object.entries(schema).some(([key, value]) => key === '$ref' || hasRef(value));
}

function isUnconstrained(schema: JsonSchema): boolean {
  return Object.keys(schema).every((key) => annotationKeys.has(key));
}

// The field that tells the branches of `after` apart: one that every branch requires, with fixed
// values that no two branches share. A field every branch fixes to the same value, such as a
// `version`, tells no branch apart.
function findTag(branches: readonly JsonSchema[]): string | null {
  const [first] = branches;

  if (first === undefined || branches.length < 2) {
    return null;
  }

  return (first.required ?? []).find((name) => isTag(branches, name)) ?? null;
}

function isTag(branches: readonly JsonSchema[], name: string): boolean {
  const lists = branches.map((branch) => {
    const property = branch.properties?.[name];

    return branch.required?.includes(name) === true && typeof property === 'object'
      ? findTagValues(property)
      : null;
  });

  return lists.every(
    (list, index) =>
      list !== null &&
      lists
        .slice(index + 1)
        .every(
          (other) =>
            other !== null &&
            list.every((value) => other.every((seen) => !isDeepEqual(value, seen))),
        ),
  );
}

// An enum split into one branch per value, so a union of the same values covers it. An object whose
// required tag field holds an enum splits the same way, one branch per value of the tag.
function toValueBranches(schema: JsonSchema, tag: string | null): readonly JsonSchema[] {
  const { enum: values, ...rest } = schema;

  if (values !== undefined && values.length >= 2) {
    return values.map((value) => toConstBranch(rest, value));
  }

  const property = tag === null ? undefined : schema.properties?.[tag];

  if (
    tag === null ||
    typeof property !== 'object' ||
    schema.required?.includes(tag) !== true ||
    property.enum === undefined ||
    property.enum.length < 2
  ) {
    return [schema];
  }

  const { enum: tagValues, ...tagRest } = property;

  return tagValues.map((value) => toTagBranch(schema, tag, toConstBranch(tagRest, value)));
}

function toConstBranch(
  rest: JsonSchema,
  value: NonNullable<JsonSchema['enum']>[number],
): JsonSchema {
  return { ...rest, const: value };
}

function toTagBranch(schema: JsonSchema, tag: string, property: JsonSchema): JsonSchema {
  return { ...schema, properties: { ...schema.properties, [tag]: property } };
}

// A branch that one branch of `after` takes whole is covered. Otherwise the closest branch's
// narrowings stand for it.
function collectBranchNarrowings(
  before: JsonSchema,
  afterBranches: readonly JsonSchema[],
  path: string,
  compare: Comparison,
): readonly Narrowing[] {
  let closest: readonly Narrowing[] | null = null;

  for (const after of afterBranches) {
    const found = collectAt(before, after, path, compare);

    if (found.length === 0) {
      return [];
    }

    if (closest === null || found.length < closest.length) {
      closest = found;
    }
  }

  return closest ?? [{ path, change: 'narrowed' }];
}

function collectProperties(
  before: JsonSchema,
  after: JsonSchema,
  path: string,
  compare: Comparison,
): readonly Narrowing[] {
  const beforeProperties = before.properties ?? {};
  const afterProperties = after.properties ?? {};

  const beforeRequired = new Set(before.required);
  const afterRequired = new Set(after.required);

  const found: Narrowing[] = [];

  for (const [name, beforeProperty] of Object.entries(beforeProperties)) {
    const fieldPath = joinPath(path, name);
    const afterProperty = Object.hasOwn(afterProperties, name) ? afterProperties[name] : undefined;

    if (afterProperty === undefined) {
      if (compare.mode === 'grows') {
        found.push({ path: fieldPath, change: 'narrowed' });
      } else if (after.additionalProperties !== undefined) {
        found.push(...collectAt(beforeProperty, after.additionalProperties, fieldPath, compare));
      }

      continue;
    }

    if (afterRequired.has(name) && !beforeRequired.has(name)) {
      found.push({ path: fieldPath, change: 'narrowed' });
    }

    found.push(...collectAt(beforeProperty, afterProperty, fieldPath, compare));
  }

  for (const [name, afterProperty] of Object.entries(afterProperties)) {
    const hasDefault = typeof afterProperty !== 'boolean' && afterProperty.default !== undefined;

    if (
      !Object.hasOwn(beforeProperties, name) &&
      (afterRequired.has(name) || (compare.mode === 'grows' && hasDefault))
    ) {
      found.push({ path: joinPath(path, name), change: 'required' });
    }
  }

  // A field that `after` names and `before` held only as an extra field is not compared, so
  // `after` can add an optional field to an object that takes extra fields.
  if (after.additionalProperties !== undefined) {
    found.push(
      ...collectAt(
        before.additionalProperties ?? true,
        after.additionalProperties,
        joinPath(path, '*'),
        compare,
      ),
    );
  }

  if (after.propertyNames !== undefined) {
    found.push(
      ...collectAt(before.propertyNames ?? { type: 'string' }, after.propertyNames, path, compare),
    );
  }

  return found;
}

function joinPath(path: string, name: string): string {
  return path === '' ? name : `${path}.${name}`;
}

function collectItems(
  before: JsonSchema,
  after: JsonSchema,
  path: string,
  compare: Comparison,
): readonly Narrowing[] {
  const beforePrefix = before.prefixItems ?? [];
  const afterPrefix = after.prefixItems ?? [];
  const beforeRest = toRestItems(before.items);
  const afterRest = toRestItems(after.items);

  const positions = Array.from(
    { length: Math.max(beforePrefix.length, afterPrefix.length) },
    (_, index) =>
      collectAt(
        beforePrefix[index] ?? beforeRest ?? true,
        afterPrefix[index] ?? afterRest ?? true,
        `${path}[${index}]`,
        compare,
      ),
  );

  const rest =
    afterRest === undefined ? [] : collectAt(beforeRest ?? true, afterRest, `${path}[]`, compare);

  return [...positions.flat(), ...rest];
}

// the schema of the items past a tuple's elements, or of every item of an array
function toRestItems(items: JsonSchema['items']): SchemaInput | undefined {
  return Array.isArray(items) ? undefined : items;
}
