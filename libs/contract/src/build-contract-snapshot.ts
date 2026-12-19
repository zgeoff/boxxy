import { getAsyncIteratorObjectSchemasDetails, getProcedureContractOrThrow } from '@orpc/contract';
import type { AnySchema, ErrorMapItem } from '@orpc/contract';
import { z } from 'zod';
import { procedures } from './constants.ts';
import { contract } from './contract.ts';
import { findDeclaredErrorTool } from './find-declared-error-tool.ts';
import { findErrorMap } from './find-error-map.ts';

// The contract as sorted JSON that ends in a newline: each procedure's metadata, the JSON Schema of
// its input and output, and each declared error's message, data schema and MCP tool.
export function buildContractSnapshot(): string {
  const snapshot = Object.fromEntries(
    Object.keys(procedures)
      .toSorted()
      .map((name) => {
        const found = getProcedureContractOrThrow(contract, name.split('.'));
        const procedure = found['~orpc'];

        const errors = Object.fromEntries(
          Object.entries<ErrorMapItem | undefined>(findErrorMap(found))
            .toSorted(([left], [right]) => (left < right ? -1 : 1))
            .map(([code, item]) => [
              code,
              {
                message: item?.message ?? null,
                data: item?.data === undefined ? null : buildJSONSchema(item.data, 'output'),
                tool: findDeclaredErrorTool(code) ?? null,
              },
            ]),
        );

        return [
          name,
          {
            meta: procedure.meta,
            input: (procedure.inputSchemas ?? []).map((schema) => buildJSONSchema(schema, 'input')),
            output: buildOutputSchemas(procedure.outputSchemas ?? []),
            errors,
          },
        ];
      }),
  );

  return `${JSON.stringify(snapshot, null, 2)}\n`;
}

function buildJSONSchema(schema: AnySchema, io: 'input' | 'output') {
  if (!(schema instanceof z.ZodType)) {
    throw new TypeError('The contract holds a schema that is not a zod schema.');
  }

  return z.toJSONSchema(schema, { io });
}

// A streamed output holds no zod schema itself, so the snapshot gives the schema of each event it
// yields.
function buildOutputSchemas(schemas: readonly AnySchema[]) {
  const streamed = getAsyncIteratorObjectSchemasDetails(schemas);

  if (streamed === undefined) {
    return schemas.map((schema) => buildJSONSchema(schema, 'output'));
  }

  return streamed.yieldSchemas.map((schema) => ({
    eventIterator: buildJSONSchema(schema, 'output'),
  }));
}
