import type { Version } from '@boxxy/engine';
import type { ItemVersion } from '@boxxy/model';
import { match } from 'ts-pattern';
import type { CallDependencies } from './types.ts';

// The version a call runs on: the live one, or a pinned one the server still keeps; null when the
// server keeps none, such as after a restart before the next put.
export function findCallVersion(
  dependencies: CallDependencies,
  version: ItemVersion,
): Version | null {
  return match(version)
    .with({ kind: 'live' }, () => dependencies.live.find())
    .with({ kind: 'pinned' }, (pinned) => dependencies.versions.find(pinned.version))
    .exhaustive();
}
