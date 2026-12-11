import type { FlowFault } from '@boxxy/engine';
import { ORPCError } from '@orpc/server';
import type { AnyORPCError } from '@orpc/server';

interface FieldsRefusedOptions {
  readonly message: string;
}

// the procedure's declared `fields_refused`
type FieldsRefused = (options: FieldsRefusedOptions) => AnyORPCError;

// The error of a filing whose route refused: the declared `fields_refused` for fields the item
// type's schema refuses. A route that fails for any other cause is no fault of the filing: the
// deployment's code threw or ran past its limit, or the version lacks the item type.
export function buildFilingRefusal(
  itemType: string,
  fault: FlowFault,
  fieldsRefused: FieldsRefused,
): AnyORPCError {
  if (fault.kind === 'fields-refused') {
    return fieldsRefused({
      message: `The item type ${itemType} refuses the fields: ${fault.issues.join('; ')}`,
    });
  }

  return new ORPCError('BAD_REQUEST', {
    message: `The item type ${itemType} routes no item: ${JSON.stringify(fault)}`,
  });
}
