import { oc } from '@orpc/contract';
import { procedures } from '../constants.ts';
import type { ProcedureName } from '../constants.ts';
import { declaredErrors } from '../declared-errors.ts';
import { buildProcedureMeta } from '../find-procedure-meta.ts';
import { buildToolMeta } from './build-tool-meta.ts';
import { toolDescriptions } from './tool-descriptions.ts';

// The writes that end something for good: a closed item and a cancelled run. Every other write only
// adds or changes state.
const destructiveProcedures: ReadonlySet<ProcedureName> = new Set(['item.close', 'run.cancel']);

// Every procedure declares `call_refused`, because middleware can answer it on any call.
export function buildProcedure(name: ProcedureName) {
  const info = procedures[name];

  const procedure = oc
    .meta(buildProcedureMeta({ name, ...info }))
    .errors({ call_refused: declaredErrors.call_refused });

  const description = toolDescriptions[name];

  return description === null
    ? procedure
    : procedure.meta(
        buildToolMeta({
          name: `boxxy_${name.replaceAll('.', '_')}`,
          description,
          annotations: {
            readOnlyHint: info.effect === 'read',
            destructiveHint: destructiveProcedures.has(name),
          },
        }),
      );
}
