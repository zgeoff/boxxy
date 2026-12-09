import { z } from 'zod';
import { declaredErrors } from '../declared-errors.ts';
import { buildProcedure } from '../procedure-builder/build-procedure.ts';

const runSchema = z.object({
  item: z.string().min(1).describe("The item's key, such as item-412."),
  key: z.string().min(1).describe('The key the flow gave the run, such as build/1.'),
});

export const runContract = {
  retry: buildProcedure('run.retry')
    .errors({
      item_not_found: declaredErrors.item_not_found,
      item_ended: declaredErrors.item_ended,
      run_not_found: declaredErrors.run_not_found,
      key_not_used_up: declaredErrors.key_not_used_up,
    })
    .input(runSchema)
    .output(runSchema),

  cancel: buildProcedure('run.cancel')
    .errors({
      item_not_found: declaredErrors.item_not_found,
      item_ended: declaredErrors.item_ended,
      run_not_found: declaredErrors.run_not_found,
    })
    .input(runSchema)
    .output(runSchema),
};
