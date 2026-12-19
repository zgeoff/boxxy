import { formatFault } from '@boxxy/engine';
import type { FlowFault } from '@boxxy/engine';
import { ORPCError } from '@orpc/server';
import type { AnyORPCError } from '@orpc/server';

interface FieldsRefusedOptions {
  readonly message: string;
}

// the procedure's declared `fields_refused`
type FieldsRefused = (options: FieldsRefusedOptions) => AnyORPCError;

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

  const lines = `The item type ${itemType} files no item: ${formatFault(fault)}`
    .split(/[\n\v\f\r\u0085\u2028\u2029]/u)
    .map((line) => line.trim())
    .filter((line) => line !== '');

  return new ORPCError('BAD_REQUEST', { message: lines.join(' ') });
}
