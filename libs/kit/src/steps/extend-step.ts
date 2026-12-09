import type { z } from 'zod';
import type { AnyStep, OutcomeSchemas, Step } from '../types.ts';

interface StepExtension<
  S extends AnyStep,
  Input extends z.ZodObject,
  Outcomes extends OutcomeSchemas,
> {
  readonly input?: (base: S['input']) => Input;
  readonly outcomes?: (base: S['outcomes']) => Outcomes;
}

type IsSameSchema<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

// Every field of the base keeps its schema, and every new field is optional.
type AddsOnlyOptionalFields<Extended extends z.ZodRawShape, Base extends z.ZodRawShape> = [
  Exclude<keyof Base, keyof Extended>,
] extends [never]
  ? {
      [K in keyof Extended]: K extends keyof Base
        ? IsSameSchema<Extended[K], Base[K]>
        : Extended[K] extends z.ZodOptional
          ? true
          : false;
    }[keyof Extended] extends true
    ? true
    : false
  : false;

// Every outcome of the base stays, and adds only optional fields. A new outcome may hold anything.
type AddsOnlyOutcomes<Extended extends OutcomeSchemas, Base extends OutcomeSchemas> = [
  Exclude<keyof Base, keyof Extended>,
] extends [never]
  ? {
      [O in keyof Base]: O extends keyof Extended
        ? AddsOnlyOptionalFields<Extended[O]['shape'], Base[O]['shape']>
        : false;
    }[keyof Base] extends true
    ? true
    : false
  : false;

type IsAddOnly<S extends AnyStep, Input extends z.ZodObject, Outcomes extends OutcomeSchemas> =
  AddsOnlyOptionalFields<Input['shape'], S['input']['shape']> extends true
    ? AddsOnlyOutcomes<Outcomes, S['outcomes']>
    : false;

// A removal or a narrowing asks for this argument, which no value fills.
type AddOnlyCheck<S extends AnyStep, Input extends z.ZodObject, Outcomes extends OutcomeSchemas> =
  IsAddOnly<S, Input, Outcomes> extends true ? [] : [addsOnlyOptionalFieldsAndOutcomes: never];

export function extendStep<
  S extends AnyStep,
  Input extends z.ZodObject = S['input'],
  Outcomes extends OutcomeSchemas = S['outcomes'],
>(
  step: S,
  extension: StepExtension<S, Input, Outcomes>,
  ...check: AddOnlyCheck<S, Input, Outcomes>
): Step<S['name'], Input, Outcomes>;

export function extendStep(
  step: AnyStep,
  extension: StepExtension<AnyStep, z.ZodObject, OutcomeSchemas>,
): AnyStep {
  return {
    ...step,
    input: extension.input === undefined ? step.input : extension.input(step.input),
    outcomes: extension.outcomes === undefined ? step.outcomes : extension.outcomes(step.outcomes),
  };
}
