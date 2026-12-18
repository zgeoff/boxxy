import type { FlowFault, Result, Routed } from '@boxxy/engine';
import { isTimedOut } from './is-timed-out.ts';

export function isRouteTimedOut(routed: Result<Routed, FlowFault>): boolean {
  return !routed.ok && isTimedOut(routed.failure);
}
