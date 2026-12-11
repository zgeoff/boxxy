import { contract } from '@boxxy/contract';
import { implement } from '@orpc/server';
import type { Implementer } from '@orpc/server';
import type { CallContext } from '../types.ts';

export type ServedImplementer = Implementer<typeof contract, CallContext>;

// the contract, implemented over the context the server gives each call
export function buildServedImplementer(): ServedImplementer {
  return implement(contract).$context<CallContext>();
}
