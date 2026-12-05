import type { CloseOutProblem, OpenItem } from '@boxxy/model';

// Only a build's open item may name a repo. A close-out that files in the item's own repo refuses
// the field, so settle never drops it.
export function collectOpenItemRepoProblems(openItems: readonly OpenItem[]): CloseOutProblem[] {
  return openItems.flatMap((openItem) =>
    openItem.repo === undefined
      ? []
      : [{ kind: 'open-item-repo' as const, title: openItem.title, repo: openItem.repo }],
  );
}
