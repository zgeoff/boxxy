import type { z } from 'zod';
import type {
  AnyWorker,
  FactBindings,
  Flow,
  FlowItem,
  FlowTools,
  MessageSchemas,
  Recipe,
  ReportSchemas,
  ReporterBinding,
  StepHandles,
  StepSchemas,
  Verdict,
} from '../types.ts';

// A flow with no reports binds no reporter. A flow with reports binds each one.
type ReporterField<Reports extends ReportSchemas> = keyof Reports extends never
  ? { readonly reporters?: Readonly<Record<never, ReporterBinding>> }
  : { readonly reporters: { readonly [R in keyof Reports]: ReporterBinding } };

// zod types the output of an object with no fields as a record of `never`, which no item's fields
// fit, so a flow that reads no field takes every item
type FieldsRead<Output> =
  Output extends Record<string, never>
    ? string extends keyof Output
      ? Record<never, never>
      : Output
    : Output;

type FlowDeclaration<
  Input extends z.ZodObject,
  Steps extends StepSchemas,
  Reports extends ReportSchemas,
  Messages extends MessageSchemas,
> = {
  readonly name: string;

  // the fields the flow reads; it parses the item's fields at routing
  readonly input: Input;

  // the key of each entry is the step's handle name
  readonly steps: Steps;
  readonly recipes: { readonly [K in keyof Steps]: Recipe<Steps[K], AnyWorker> };
  readonly reports?: Reports;
  readonly receives?: Messages;
  readonly facts?: FactBindings;

  // Pure: no I/O, no clock, no random number. A return of nothing means the item waits on the runs
  // and items the flow started.
  readonly run: (
    item: FlowItem<FieldsRead<z.output<Input>>>,
    steps: StepHandles<Steps>,
    tools: FlowTools<Reports, Messages>,
  ) => Promise<Verdict | void> | Verdict | void;
} & ReporterField<Reports>;

export function defineFlow<
  Input extends z.ZodObject,
  Steps extends StepSchemas,
  Reports extends ReportSchemas = Record<never, z.ZodObject>,
  Messages extends MessageSchemas = Record<never, z.ZodObject>,
>(
  flow: FlowDeclaration<Input, Steps, Reports, Messages>,
): Flow<FieldsRead<z.output<Input>>, NoInfer<Reports>, NoInfer<Messages>> {
  return flow;
}
