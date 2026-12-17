import { flowFaultSchema } from '@boxxy/engine';
import { isRecord } from '@zgeoff/std';
import { z } from 'zod';

// The column can hold a fault the server wrote under an older shape: a thrown message or an issue
// that was not text, or a timeout that names no request. Each reads as the current shape.
export const storedFaultsSchema = z.array(z.preprocess(toCurrentFault, flowFaultSchema));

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
