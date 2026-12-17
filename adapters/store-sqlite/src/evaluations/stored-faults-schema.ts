import { flowFaultSchema } from '@boxxy/engine';
import { isRecord } from '@zgeoff/std';
import { z } from 'zod';
import { faultsVersion } from './constants.ts';

const versionedSchema = z
  .object({ version: z.literal(faultsVersion), faults: z.array(flowFaultSchema) })
  .transform((stored) => stored.faults);

// A bare array has no version, and its faults can have an older shape: a thrown message or an
// issue that was not text, or a timeout that names no request. Each reads as the current shape.
const unversionedSchema = z.array(z.preprocess(toCurrentFault, flowFaultSchema));

// the faults column, parsed from its JSON
export const storedFaultsSchema = z.union([versionedSchema, unversionedSchema]);

function toCurrentFault(stored: unknown): unknown {
  if (!isRecord(stored)) {
    return stored;
  }

  const fault: Record<string, unknown> = { ...stored };

  if ('message' in fault) {
    fault['message'] = toText(fault['message']);
  }

  if (Array.isArray(fault['issues'])) {
    fault['issues'] = fault['issues'].map(toText);
  }

  if (fault['kind'] === 'timed-out' && fault['request'] === undefined) {
    fault['request'] = null;
  }

  return fault;
}

// a value parsed from JSON text always stringifies back
function toText(value: unknown): string {
  return typeof value === 'string' ? value : JSON.stringify(value);
}
