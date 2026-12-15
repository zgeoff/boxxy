import { oc } from '@orpc/contract';
import { procedures } from '../constants.ts';
import type { ProcedureName } from '../constants.ts';
import { declaredErrors } from '../declared-errors.ts';
import { buildProcedureMeta } from '../find-procedure-meta.ts';
import { buildToolMeta } from './build-tool-meta.ts';
import { toolDescriptions } from './tool-descriptions.ts';

// Every procedure declares `call_refused`, because middleware can answer it on any call.
export function buildProcedure(name: ProcedureName) {
  const procedure = oc
    .meta(buildProcedureMeta({ name, ...procedures[name] }))
    .errors({ call_refused: declaredErrors.call_refused });

  const description = toolDescriptions[name];

  return description === null
    ? procedure
    : procedure.meta(buildToolMeta({ name: `boxxy_${name.replaceAll('.', '_')}`, description }));
}
