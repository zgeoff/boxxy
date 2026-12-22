import type { AnyFlow, AnyItemType } from '@boxxy/kit';
import type { FlowOutcome } from './build-replay.ts';
import { buildReplay } from './build-replay.ts';
import { describeThrown } from './describe-thrown.ts';
import { formatIssues } from './format-issues.ts';
import type { EvaluateInput, Evaluation } from './types.ts';

// Replays the flow from the top against the item's history. Pure: it reads no store, clock or
// environment, and awaits nothing but the flow's own promises, the drain and the report parses.
export async function evaluate(input: EvaluateInput): Promise<Evaluation> {
  const close = input.history.find((entry) => entry.kind === 'close');

  if (close !== undefined) {
    return {
      intents: [],
      verdict: { kind: 'end', reason: close.reason },
      reads: [],
      awaits: [],
      faults: [],
    };
  }

  // A copy of the stored fields, which are plain data, so a flow that changes a field changes
  // nothing the caller holds. A copy after the parse would refuse a transform's function output.
  const fields = await resolveFields(
    input.itemType,
    input.flow,
    structuredClone(input.item.fields),
  );

  if (!fields.ok) {
    return {
      intents: [],
      verdict: { kind: 'hold', reason: 'flow fault', key: null },
      reads: [],
      awaits: [],
      faults: [{ kind: 'fields-refused', issues: fields.issues }],
    };
  }

  const replay = buildReplay(input);
  const settled: { outcome: FlowOutcome } = { outcome: { kind: 'pending' } };
  const item = { ...input.item, fields: fields.value };

  const runFlow = async (): Promise<void> => {
    try {
      const returned: unknown = await Reflect.apply(input.flow.run, undefined, [
        item,
        replay.steps,
        replay.tools,
      ]);

      settled.outcome = { kind: 'returned', returned };
    } catch (error) {
      settled.outcome = { kind: 'threw', message: describeThrown(error) };
    }
  };

  const running = runFlow();

  await input.drain();
  await Promise.all(replay.reportParses);

  // no await between the parses and here, so the outcome and the intents are from one moment
  const evaluation = replay.collectEvaluation(settled.outcome);

  // the evaluation is ready, so it ends the race even when the flow never settles
  await Promise.race([Promise.resolve(evaluation), running]);

  return evaluation;
}

type ParsedFields =
  | { readonly ok: true; readonly value: unknown }
  | { readonly ok: false; readonly issues: readonly string[] };

// The item type's schema parses the stored fields first, then the flow's input. The async parse
// lets a schema with an async refinement parse at all.
async function resolveFields(
  itemType: AnyItemType,
  flow: AnyFlow,
  stored: object,
): Promise<ParsedFields> {
  const typed = await itemType.schema.safeParseAsync(stored);

  if (!typed.success) {
    return { ok: false, issues: formatIssues('fields', typed.error.issues) };
  }

  const read = await flow.input.safeParseAsync(typed.data);

  if (!read.success) {
    return { ok: false, issues: formatIssues('fields', read.error.issues) };
  }

  return { ok: true, value: read.data };
}
