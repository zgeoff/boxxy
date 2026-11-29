import type { RefusalDetail } from '@boxxy/model';

// A refusal as one line: "<code> (<problem>): <message>", with no parentheses when it has no
// problem.
export function formatRefusal(refusal: RefusalDetail): string {
  const problem = refusal.problem === null ? '' : ` (${refusal.problem})`;

  return `${refusal.code}${problem}: ${refusal.message}`;
}
