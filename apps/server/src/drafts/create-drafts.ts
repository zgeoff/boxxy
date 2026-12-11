import invariant from 'tiny-invariant';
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

export interface ExpiredDraft {
  readonly draft: Draft;

  // the ids of the tries filed on it
  readonly tries: readonly string[];
}

export interface Drafts {
  // The owner's draft of the version that has not expired, or else a new draft. Null when the server
  // already holds the most drafts.
  readonly put: (owner: string, version: string, nowMs: number) => Draft | null;

  // true when the server holds the most drafts that have not expired, so a put loads nothing
  readonly isFull: (nowMs: number) => boolean;

  // the owner's drafts that have not expired, oldest first
  readonly list: (owner: string, nowMs: number) => readonly Draft[];

  // null for an id no draft of the owner's has, or a draft that has expired
  readonly find: (id: string, owner: string, nowMs: number) => Draft | null;

  // keeps the try filed on the draft, for as long as the server runs
  readonly addTry: (id: string, tryID: string) => void;

  // true once the draft the try was filed on has expired; false for a try filed on no draft
  readonly isTryExpired: (tryID: string, nowMs: number) => boolean;

  // the drafts that have expired and that no expiry has removed yet, each with its tries
  readonly collectExpired: (nowMs: number) => readonly ExpiredDraft[];

  // Forgets the draft once its expiry is written. Its tries stay expired.
  readonly remove: (id: string) => void;
}

// The drafts the server holds, in its memory. A restart loses every draft, as it loses every
// version. An expired draft stops counting at once, and stays held until its expiry is written.
export function createDrafts(): Drafts {
  let held: readonly Draft[] = [];

  // the draft each try was filed on, by try id
  const tries = new Map<string, Draft>();

  const collectUnexpired = (nowMs: number): readonly Draft[] =>
    held.filter((draft) => draft.expiresAt > nowMs);

  return {
    put: (owner, version, nowMs) => {
      const unexpired = collectUnexpired(nowMs);
      const same = unexpired.find((draft) => draft.owner === owner && draft.version === version);

      if (same !== undefined) {
        return same;
      }

      if (unexpired.length >= maxDrafts) {
        return null;
      }

      const draft = {
        id: `d_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`,
        owner,
        version,
        expiresAt: nowMs + draftLifetimeMs,
      };

      held = [...held, draft];

      return draft;
    },

    isFull: (nowMs) => collectUnexpired(nowMs).length >= maxDrafts,

    list: (owner, nowMs) => collectUnexpired(nowMs).filter((draft) => draft.owner === owner),

    find: (id, owner, nowMs) =>
      collectUnexpired(nowMs).find((draft) => draft.id === id && draft.owner === owner) ?? null,

    addTry: (id, tryID) => {
      const draft = held.find((candidate) => candidate.id === id);

      invariant(draft, `the try ${tryID} was filed on no draft ${id}`);

      tries.set(tryID, draft);
    },

    isTryExpired: (tryID, nowMs) => (tries.get(tryID)?.expiresAt ?? Infinity) <= nowMs,

    collectExpired: (nowMs) =>
      held
        .filter((draft) => draft.expiresAt <= nowMs)
        .map((draft) => ({
          draft,
          tries: [...tries].flatMap(([tryID, filedOn]) => (filedOn === draft ? [tryID] : [])),
        })),

    remove: (id) => {
      held = held.filter((draft) => draft.id !== id);
    },
  };
}
