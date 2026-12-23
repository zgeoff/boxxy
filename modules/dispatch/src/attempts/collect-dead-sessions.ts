import type { SessionLink } from './types.ts';

// The ids of the attempts whose session no run can continue: the attempts joined by recorded links
// form one session, which is dead when none of them is open or the newest under its key. An item
// with a link never recorded keeps every attempt, since its sessions are unknown.
export function collectDeadSessions(links: readonly SessionLink[]): readonly string[] {
  const unknownItems = new Set(
    links.flatMap((link) => (link.continued.kind === 'unrecorded' ? [link.item] : [])),
  );

  const known = links.filter((link) => !unknownItems.has(link.item));
  const groups = collectGroups(known);

  const liveGroups = new Set(
    known.flatMap((link) => (link.open || link.newest ? [groups.get(link.attemptId)] : [])),
  );

  return known.flatMap((link) =>
    liveGroups.has(groups.get(link.attemptId)) ? [] : [link.attemptId],
  );
}

// each attempt's group, named by one of its attempts
function collectGroups(links: readonly SessionLink[]): ReadonlyMap<string, string> {
  const parents = new Map(links.map((link) => [link.attemptId, link.attemptId]));

  const getRoot = (attemptId: string): string => {
    let root = attemptId;

    for (let parent = parents.get(root); parent !== undefined && parent !== root;) {
      root = parent;
      parent = parents.get(root);
    }

    return root;
  };

  for (const link of links) {
    // a link to an attempt the read left out, such as a forgotten one, joins no group
    if (link.continued.kind === 'recorded' && link.continued.attemptId !== null) {
      const predecessor = link.continued.attemptId;

      if (parents.has(predecessor)) {
        parents.set(getRoot(link.attemptId), getRoot(predecessor));
      }
    }
  }

  return new Map(links.map((link) => [link.attemptId, getRoot(link.attemptId)]));
}
