import { annotationKeys } from './constants.ts';
import { isDeepEqual } from './is-deep-equal.ts';
import type { JsonSchema, SchemaInput } from './types.ts';

const lengthBounds: readonly { readonly key: string; readonly side: 'lower' | 'upper' }[] = [
  { key: 'minLength', side: 'lower' },
  { key: 'maxLength', side: 'upper' },
  { key: 'minItems', side: 'lower' },
  { key: 'maxItems', side: 'upper' },
  { key: 'minProperties', side: 'lower' },
  { key: 'maxProperties', side: 'upper' },
];

export function isValueNarrowed(before: JsonSchema, after: JsonSchema): boolean {
  return (
    isTypeNarrowed(before, after) ||
    isEnumNarrowed(before, after) ||
    isBoundNarrowed(findLowerBound(before), findLowerBound(after), 'lower') ||
    isBoundNarrowed(findUpperBound(before), findUpperBound(after), 'upper') ||
    lengthBounds.some((bound) =>
      isBoundNarrowed(toInclusive(before[bound.key]), toInclusive(after[bound.key]), bound.side),
    ) ||
    isMultipleNarrowed(before.multipleOf, after.multipleOf) ||
    isPatternNarrowed(before, after) ||
    (after.format !== undefined && after.format !== before.format) ||
    isUnmodelledNarrowed(before, after)
  );
}

function isTypeNarrowed(before: JsonSchema, after: JsonSchema): boolean {
  const afterTypes = findTypes(after);

  if (afterTypes === null) {
    return false;
  }

  const beforeTypes = findTypes(before);

  return (
    beforeTypes === null ||
    beforeTypes.some(
      (type) =>
        !afterTypes.includes(type) && !(type === 'integer' && afterTypes.includes('number')),
    )
  );
}

export function findTypes(schema: JsonSchema): readonly string[] | null {
  if (schema.type === undefined) {
    return null;
  }

  return typeof schema.type === 'string' ? [schema.type] : schema.type;
}

function isEnumNarrowed(before: JsonSchema, after: JsonSchema): boolean {
  const afterValues = findValues(after);

  if (afterValues === null) {
    return false;
  }

  const beforeValues = findValues(before);

  return (
    beforeValues === null ||
    beforeValues.some((value) => !afterValues.some((other) => isDeepEqual(other, value)))
  );
}

export function findValues(schema: JsonSchema): readonly unknown[] | null {
  if (schema.const !== undefined) {
    return [schema.const];
  }

  return schema.enum ?? null;
}

interface Bound {
  readonly value: number;
  readonly exclusive: boolean;
}

function isBoundNarrowed(
  before: Bound | null,
  after: Bound | null,
  side: 'lower' | 'upper',
): boolean {
  if (after === null) {
    return false;
  }

  if (before === null) {
    return true;
  }

  if (after.value === before.value) {
    return after.exclusive && !before.exclusive;
  }

  return side === 'lower' ? after.value > before.value : after.value < before.value;
}

function findLowerBound(schema: JsonSchema): Bound | null {
  return pickTighter(
    toInclusive(schema.minimum),
    toExclusive(schema.exclusiveMinimum),
    (left, right) => left > right,
  );
}

// at the same value, an exclusive bound is the tighter
function pickTighter(
  inclusive: Bound | null,
  exclusive: Bound | null,
  isBeyond: (left: number, right: number) => boolean,
): Bound | null {
  if (inclusive === null || exclusive === null) {
    return inclusive ?? exclusive;
  }

  return isBeyond(inclusive.value, exclusive.value) ? inclusive : exclusive;
}

function toInclusive(value: unknown): Bound | null {
  return typeof value === 'number' ? { value, exclusive: false } : null;
}

function toExclusive(value: unknown): Bound | null {
  return typeof value === 'number' ? { value, exclusive: true } : null;
}

function findUpperBound(schema: JsonSchema): Bound | null {
  return pickTighter(
    toInclusive(schema.maximum),
    toExclusive(schema.exclusiveMaximum),
    (left, right) => left < right,
  );
}

// Every value `before` takes is a multiple of `after`'s step only when `before`'s step is one.
function isMultipleNarrowed(before: unknown, after: unknown): boolean {
  if (typeof after !== 'number') {
    return false;
  }

  return typeof before !== 'number' || !Number.isInteger(before / after);
}

// The comparison can't tell whether one pattern takes every string another does, so any pattern
// that `before` lacks narrows, a looser one too.
function isPatternNarrowed(before: JsonSchema, after: JsonSchema): boolean {
  const beforePatterns = collectPatterns(before);

  return collectPatterns(after).some((pattern) => !beforePatterns.includes(pattern));
}

function collectPatterns(schema: JsonSchema): readonly string[] {
  const own = schema.pattern === undefined ? [] : [schema.pattern];

  return [
    ...own,
    ...(schema.allOf ?? []).flatMap((member) =>
      isPatternOnly(member) && typeof member.pattern === 'string' ? [member.pattern] : [],
    ),
  ];
}

function isPatternOnly(member: SchemaInput): member is JsonSchema {
  return typeof member === 'object' && Object.keys(member).every((key) => key === 'pattern');
}

const modelledKeys = new Set([
  ...annotationKeys,
  'type',
  'enum',
  'const',
  'anyOf',
  'oneOf',
  'allOf',
  'properties',
  'required',
  'additionalProperties',
  'propertyNames',
  'items',
  'prefixItems',
  'minimum',
  'exclusiveMinimum',
  'maximum',
  'exclusiveMaximum',
  'minLength',
  'maxLength',
  'minItems',
  'maxItems',
  'minProperties',
  'maxProperties',
  'multipleOf',
  'pattern',
  'format',
]);

function isUnmodelledNarrowed(before: JsonSchema, after: JsonSchema): boolean {
  const unmodelled = Object.keys(after).filter((key) => !modelledKeys.has(key));

  return (
    unmodelled.some((key) => !isDeepEqual(before[key], after[key])) ||
    !isDeepEqual(collectOtherMembers(before), collectOtherMembers(after))
  );
}

function collectOtherMembers(schema: JsonSchema): readonly SchemaInput[] {
  return (schema.allOf ?? []).filter((member) => !isPatternOnly(member));
}
