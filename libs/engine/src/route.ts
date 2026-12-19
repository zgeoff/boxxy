import type { AnyItemType, RouteView } from '@boxxy/kit';
import { z } from 'zod';
import { describeThrown } from './describe-thrown.ts';
import { collectDroppedFieldIssues } from './fields/collect-dropped-field-issues.ts';
import { findBodyInFields } from './fields/find-body-in-fields.ts';
import { formatIssues } from './format-issues.ts';
import type { FlowFault, Result, RouteInput, Routed } from './types.ts';

// Synchronous, so a schema with an async refinement throws.
export function route(input: RouteInput): Result<Routed, FlowFault> {
  try {
    return pickRoute(input);
  } catch (error) {
    return { ok: false, failure: { kind: 'threw', message: describeThrown(error) } };
  }
}

// A route returns a flow by its type, but its argument's type admits no value, so it is called
// untyped and its return checked for the two parts routing reads.
const routedFlowSchema = z.object({ name: z.string(), input: z.instanceof(z.ZodObject) });

function pickRoute(input: RouteInput): Result<Routed, FlowFault> {
  const misplaced = findBodyInFields(input.item.fields);

  if (misplaced !== null) {
    return { ok: false, failure: { kind: 'fields-refused', issues: [misplaced] } };
  }

  const droppedFieldIssues = input.refuseUnknownFields
    ? collectDroppedFieldIssues(input.itemType.schema, input.item.fields)
    : [];

  if (droppedFieldIssues.length > 0) {
    return { ok: false, failure: { kind: 'fields-refused', issues: droppedFieldIssues } };
  }

  const typed = input.itemType.schema.safeParse(structuredClone(input.item.fields));

  if (!typed.success) {
    return {
      ok: false,
      failure: { kind: 'fields-refused', issues: formatIssues('fields', typed.error.issues) },
    };
  }

  const picked = routedFlowSchema.safeParse(
    pickFlow(input.itemType, {
      key: input.item.key,
      title: input.item.title,
      fields: typed.data,
    }),
  );

  if (!picked.success) {
    return { ok: false, failure: { kind: 'threw', message: 'the route returned no flow' } };
  }

  const read = picked.data.input.safeParse(typed.data);

  if (!read.success) {
    return {
      ok: false,
      failure: { kind: 'fields-refused', issues: formatIssues('fields', read.error.issues) },
    };
  }

  return { ok: true, value: { flow: picked.data.name } };
}

function pickFlow(itemType: AnyItemType, view: RouteView<unknown>): unknown {
  if (itemType.route === undefined) {
    return itemType.flow;
  }

  const routed: unknown = Reflect.apply(itemType.route, undefined, [view]);

  return routed;
}
