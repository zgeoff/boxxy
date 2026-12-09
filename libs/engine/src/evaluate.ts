import type { AnyFlow, AnyItemType } from '@boxxy/kit';
import type { FlowOutcome } from './build-replay.ts';
import { buildReplay } from './build-replay.ts';
import { formatIssues } from './format-issues.ts';
import type { EvaluateInput, Evaluation } from './types.ts';

// Replays the flow from the top against the item's history. Pure: it reads no store, clock or
// environment, and awaits nothing but the flow's own promises and the drain.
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

  const fields = parseFields(input.itemType, input.flow, input.item.fields);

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

  void (async () => {
    try {
      const returned: unknown = await Reflect.apply(input.flow.run, undefined, [
        item,
        replay.steps,
        replay.tools,
      ]);

      settled.outcome = { kind: 'returned', returned };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);

      settled.outcome = { kind: 'threw', message };
    }
  })();

  await input.drain();

  return replay.collectEvaluation(settled.outcome);
}

type ParsedFields =
  | { readonly ok: true; readonly value: unknown }
  | { readonly ok: false; readonly issues: readonly string[] };

// the item type's schema parses the stored fields first, then the flow's input
function parseFields(itemType: AnyItemType, flow: AnyFlow, stored: object): ParsedFields {
  const typed = itemType.schema.safeParse(stored);

  if (!typed.success) {
    return { ok: false, issues: formatIssues('fields', typed.error.issues) };
  }

  const read = flow.input.safeParse(typed.data);

  if (!read.success) {
    return { ok: false, issues: formatIssues('fields', read.error.issues) };
  }

  return { ok: true, value: read.data };
}
