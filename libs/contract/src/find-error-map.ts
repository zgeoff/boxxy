import type { AnyProcedureContract, ErrorMap } from '@orpc/contract';

// A procedure found by its path comes back with `any` for its error map.
export function findErrorMap(procedure: AnyProcedureContract): ErrorMap {
  const errorMap: unknown = procedure['~orpc'].errorMap;

  if (!isErrorMap(errorMap)) {
    throw new TypeError('The procedure holds no error map.');
  }

  return errorMap;
}

function isErrorMap(value: unknown): value is ErrorMap {
  return typeof value === 'object' && value !== null;
}
