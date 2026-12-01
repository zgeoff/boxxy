import type { EngineOutcome, ForcedFailure } from '../types.ts';
import type { HoldReason } from './types.ts';

// the failures where the host or atc lost the session; none counts toward `maxAttempts` or an
// edge's `max`
export const hostFailures = [
  'spawn-lost',
  'session-lost',
  'resume-lost',
  'host-unavailable',
] as const satisfies readonly ForcedFailure[];

// the host failures in a row at one phase that hold the item with `host failures used up`
export const maxHostFailuresInARow = 5;

// the outcomes that only the engine writes; a phase kind lists neither
export const engineOutcomes = [
  'lost',
  'unsettleable',
  'skipped',
] as const satisfies readonly EngineOutcome[];

// the holds that only the engine gives; the rules name none of them, so a report can tell the two apart
export const engineHoldReasons = [
  'attempts used up',
  'rounds used up',
  'outcome not in rules',
  'host failures used up',
] as const satisfies readonly HoldReason[];
