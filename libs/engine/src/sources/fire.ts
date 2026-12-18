import type { Filing } from '@boxxy/kit';
import { z } from 'zod';
import { describeThrown } from '../describe-thrown.ts';
import type { FireInput, FlowFault, Result } from '../types.ts';

// Synchronous, as a route is, so a schema with an async refinement throws. A `file` that returns
// anything but a list of filings faults as one that threw.
export function fire(input: FireInput): Result<readonly Filing[], FlowFault> {
  try {
    return pickFilings(input);
  } catch (error) {
    return { ok: false, failure: { kind: 'threw', message: describeThrown(error) } };
  }
}

const fieldsSchema = z.record(z.string(), z.unknown());

const filingShape = z.object({
  key: z.string().min(1),
  type: z.string(),
  title: z.string(),
  body: z.string().optional(),
  fields: fieldsSchema.transform((fields) => toJSONFields(fields)),
});

const filingsSchema = z.array(filingShape);

function pickFilings(input: FireInput): Result<readonly Filing[], FlowFault> {
  const on = input.source.on;

  if (on.kind !== 'event') {
    return {
      ok: false,
      failure: { kind: 'threw', message: `the source ${input.source.name} waits on no event` },
    };
  }

  const parsed = on.payload.safeParse(structuredClone(input.payload));

  if (!parsed.success) {
    return {
      ok: false,
      failure: {
        kind: 'payload-refused',
        source: input.source.name,
        issues: formatPayloadIssues(parsed.error.issues),
      },
    };
  }

  const returned: unknown = Reflect.apply(input.source.file, undefined, [
    { at: input.at, payload: parsed.data, live: input.live },
  ]);

  const filings = filingsSchema.safeParse(returned);

  if (!filings.success) {
    const issues = formatPayloadIssues(filings.error.issues).join('; ');

    return {
      ok: false,
      failure: {
        kind: 'threw',
        message: `the source ${input.source.name} returned no list of filings: ${issues}`,
      },
    };
  }

  return { ok: true, value: filings.data.map((filing) => toFiling(filing)) };
}

// one line per issue, as `linkID: Required`
function formatPayloadIssues(issues: readonly z.core.$ZodIssue[]): string[] {
  return issues.map((issue) => {
    const path = issue.path.map(String).join('.');

    return path === '' ? issue.message : `${path}: ${issue.message}`;
  });
}

// The JSON data the store would write, so the evaluator's reply clones. A value JSON can't hold
// throws here, where it faults the source, and an undefined field drops out.
function toJSONFields(fields: Readonly<Record<string, unknown>>): Record<string, unknown> {
  const text = JSON.stringify(fields, (key, value: unknown) => {
    // JSON.stringify drops a function without a word
    if (typeof value === 'function') {
      throw new TypeError(`the filing's field ${key} holds a function`);
    }

    return value;
  });

  return fieldsSchema.parse(JSON.parse(text));
}

function toFiling(filing: z.output<typeof filingShape>): Filing {
  const { body, ...rest } = filing;

  return body === undefined ? rest : { ...rest, body };
}
