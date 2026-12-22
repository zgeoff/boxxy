import { draftLifetimeMs, maxDrafts } from '../constants.ts';

export interface Draft {
  readonly id: string;

  // the caller who put it, the only one who lists it or files a try on it
  readonly owner: string;

  // the hash of the version the draft's files built
  readonly version: string;

  // ms since the epoch
  readonly expiresAt: number;
}

export interface Drafts {
  // the most drafts that have not expired the server holds at once
  readonly limit: number;

  // The owner's draft of the version that has not expired, or else a new draft. Null when the server
  // already holds the most drafts.
  readonly put: (owner: string, version: string, nowMs: number) => Draft | null;

  // true when the server holds the most drafts that have not expired, so a put loads nothing
  readonly isFull: (nowMs: number) => boolean;

  // the owner's drafts that have not expired, oldest first
  readonly list: (owner: string, nowMs: number) => readonly Draft[];

  // null for an id no draft of the owner's has, or a draft that has expired
  readonly find: (id: string, owner: string, nowMs: number) => Draft | null;

  // keeps the try filed on the draft until its expiry is written
  readonly addTry: (draft: Draft, tryID: string) => void;

  // the tries whose draft has expired and whose expiry is not written yet
  readonly collectExpiredTries: (nowMs: number) => readonly string[];

  // forgets the tries once their expiry is written
  readonly removeTries: (tryIDs: readonly string[]) => void;
}

// The drafts the server holds, in its memory. A restart loses every draft, as it loses every
// version. A try stays held after its draft expires, until its expiry is written, so a try filed
// as its draft expires is still written.
export function createDrafts(limit: number = maxDrafts): Drafts {
  let held: readonly Draft[] = [];

  // the expiry time of the draft each try was filed on, by try id
  const tries = new Map<string, number>();

  const collectUnexpired = (nowMs: number): readonly Draft[] => {
    held = held.filter((draft) => draft.expiresAt > nowMs);

    return held;
  };

  return {
    limit,

    put: (owner, version, nowMs) => {
      const unexpired = collectUnexpired(nowMs);
      const same = unexpired.find((draft) => draft.owner === owner && draft.version === version);

      if (same !== undefined) {
        return same;
      }

      if (unexpired.length >= limit) {
        return null;
      }

      const draft = {
        id: `d_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`,
        owner,
        version,
        expiresAt: nowMs + draftLifetimeMs,
      };

      held = [...unexpired, draft];

      return draft;
    },

    isFull: (nowMs) => collectUnexpired(nowMs).length >= limit,

    list: (owner, nowMs) => collectUnexpired(nowMs).filter((draft) => draft.owner === owner),

    find: (id, owner, nowMs) =>
      collectUnexpired(nowMs).find((draft) => draft.id === id && draft.owner === owner) ?? null,

    addTry: (draft, tryID) => {
      tries.set(tryID, draft.expiresAt);
    },

    collectExpiredTries: (nowMs) =>
      [...tries].flatMap(([tryID, expiresAt]) => (expiresAt <= nowMs ? [tryID] : [])),

    removeTries: (tryIDs) => {
      for (const tryID of tryIDs) {
        tries.delete(tryID);
      }
    },
  };
}
