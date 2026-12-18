import { oc } from '@orpc/contract';
import { procedures } from '../constants.ts';
import type { ProcedureName } from '../constants.ts';
import { declaredErrors } from '../declared-errors.ts';
import { buildProcedureMeta } from '../find-procedure-meta.ts';
import { buildToolMeta } from './build-tool-meta.ts';
import { tools } from './tools.ts';
import type { ToolAnnotations } from './types.ts';

// Every procedure declares `call_refused`, because middleware can answer it on any call.
export function buildProcedure(name: ProcedureName) {
  const procedure = oc
    .meta(buildProcedureMeta({ name, ...procedures[name] }))
    .errors({ call_refused: declaredErrors.call_refused });

  const tool = tools[name];

  if (tool === null) {
    return procedure;
  }

  // the table's type gives a tool both hints exactly when its procedure writes
  const annotations: ToolAnnotations =
    'destructive' in tool
      ? {
          readOnlyHint: false,
          destructiveHint: tool.destructive,
          idempotentHint: tool.idempotent,
          openWorldHint: false,
        }
      : { readOnlyHint: true, openWorldHint: false };

  return procedure.meta(
    buildToolMeta({
      name: `boxxy_${name.replaceAll('.', '_')}`,
      description: tool.description,
      annotations,
    }),
  );
}
