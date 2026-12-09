import type { Match, MatchCheck, Pool, RunView, SortKey } from '../types.ts';

interface PoolDeclaration<M extends Match> {
  readonly name: string;
  readonly takes: M & MatchCheck<NoInfer<M>>;

  // pure, like a flow
  readonly order: (run: RunView<NoInfer<M>>) => SortKey;
}

export function definePool<const M extends Match>(pool: PoolDeclaration<M>): Pool<M> {
  return pool;
}
