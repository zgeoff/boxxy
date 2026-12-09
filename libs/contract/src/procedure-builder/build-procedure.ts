import { oc } from '@orpc/contract';
import { procedures } from '../constants.ts';
import type { ProcedureName } from '../constants.ts';
import { declaredErrors } from '../declared-errors.ts';
import { buildProcedureMeta } from '../find-procedure-meta.ts';
import { buildToolMeta } from './build-tool-meta.ts';
import { toolDescriptions } from './tool-descriptions.ts';

// The start of every procedure: its name, effect and local-only mark, its tool's name and
// description, and `call_refused`, which middleware can answer on any call.
export function buildProcedure(name: ProcedureName) {
  return oc
    .meta(buildProcedureMeta({ name, ...procedures[name] }))
    .meta(
      buildToolMeta({
        name: `boxxy_${name.replaceAll('.', '_')}`,
        description: toolDescriptions[name],
      }),
    )
    .errors({ call_refused: declaredErrors.call_refused });
}
