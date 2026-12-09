import type { Source, SourceTrigger } from '../types.ts';

export function defineSource<Trigger extends SourceTrigger>(
  source: Source<Trigger>,
): Source<Trigger> {
  return source;
}
