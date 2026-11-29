import { isCapacityRefusal } from './is-capacity-refusal.ts';
import type { AtcCallError } from './mcp/atc-call-error.ts';

// A host that atc cannot ready answers `host_unavailable`. With no RAM budget left it is a refusal
// for capacity; for any other problem, such as a refused connection, the host is unreachable and
// may come back.
export function pickRefusalCause(error: AtcCallError): 'capacity' | 'host-unavailable' | 'other' {
  if (isCapacityRefusal(error)) {
    return 'capacity';
  }

  return error.code === 'host_unavailable' ? 'host-unavailable' : 'other';
}
