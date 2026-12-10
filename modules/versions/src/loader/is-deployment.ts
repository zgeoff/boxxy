import type { Deployment } from '@boxxy/kit';
import { isRecord } from '@zgeoff/std';

// Only the lists the check walks first: the check throws on any other part it can't read, and the
// answer reports that throw as a failed load.
export function isDeployment(value: unknown): value is Deployment {
  return (
    isRecord(value) &&
    Array.isArray(value['plugins']) &&
    Array.isArray(value['limits']) &&
    Array.isArray(value['pools'])
  );
}
