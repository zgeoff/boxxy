import { defineMeta } from '@orpc/contract';
import type { ProcedureName } from './constants.ts';
import type { ProcedureInfo } from './types.ts';

interface ProcedureMeta extends ProcedureInfo {
  readonly name: ProcedureName;
}

// Each procedure's name, effect and local-only mark, which the server reads off the procedure.
export const [buildProcedureMeta, findProcedureMeta] = defineMeta(
  'boxxy',
  (incoming: ProcedureMeta) => incoming,
);
