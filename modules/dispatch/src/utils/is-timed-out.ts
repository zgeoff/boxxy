import type { FlowFault } from '@boxxy/engine';

export function isTimedOut(fault: FlowFault): boolean {
  return fault.kind === 'timed-out';
}
