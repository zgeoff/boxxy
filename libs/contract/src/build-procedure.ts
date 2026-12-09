import { oc } from '@orpc/contract';
import { procedures } from './constants.ts';
import type { ProcedureName } from './constants.ts';
import { declaredErrors } from './declared-errors.ts';
import { buildProcedureMeta } from './find-procedure-meta.ts';

// The start of every procedure: its name, effect and local-only mark, and `call_refused`, which
// middleware can answer on any call.
export function buildProcedure(name: ProcedureName) {
  return oc
    .meta(buildProcedureMeta({ name, ...procedures[name] }))
    .errors({ call_refused: declaredErrors.call_refused });
}
