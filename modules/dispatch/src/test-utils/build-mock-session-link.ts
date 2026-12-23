import type { SessionLink } from '../attempts/types.ts';

// a closed attempt of `note-1` that continues none and that a newer attempt under its key superseded
export function buildMockSessionLink(
  link: Partial<SessionLink> & Pick<SessionLink, 'attemptId'>,
): SessionLink {
  return {
    item: 'note-1',
    continued: { kind: 'recorded', attemptId: null },
    open: false,
    newest: false,
    ...link,
  };
}
