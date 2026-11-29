import type { RefusalDetail } from '@boxxy/model';

// A refusal as one line: "<code> (<problem>): <message>", with no parentheses when it has no
// problem, and each run of whitespace in the message as one space.
export function formatRefusal(refusal: RefusalDetail): string {
  const problem = refusal.problem === null ? '' : ` (${refusal.problem})`;
  const message = refusal.message.replaceAll(/\s+/gu, ' ').trim();

  return `${refusal.code}${problem}: ${message}`;
}
