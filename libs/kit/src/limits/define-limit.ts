import type { Limit, Match, MatchCheck } from '../types.ts';

interface LimitDeclaration<M extends Match> {
  readonly name: string;
  readonly max: number;
  readonly counts: M & MatchCheck<NoInfer<M>>;
}

export function defineLimit<const M extends Match>(limit: LimitDeclaration<M>): Limit<M> {
  return limit;
}
