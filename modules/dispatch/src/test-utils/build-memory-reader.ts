import { isDeepStrictEqual } from 'node:util';
import { buildItemRevision, buildItemViews } from '@boxxy/model';
import type {
  AtcSessionId,
  AttemptRow,
  CapacityRefusalRow,
  EvidenceRow,
  Instant,
  ItemDetailRows,
  ItemRow,
  ItemRules,
  ItemSetRows,
  ItemShipped,
  ItemView,
  ItemWithLevers,
  OutboxFact,
  PullRequestRow,
  RelationRow,
  StoreReader,
  Wake,
} from '@boxxy/model';
import { collectMemoryLimitFills } from './collect-memory-limit-fills.ts';
import { compareText } from './compare-text.ts';
import type { MemoryTables } from './types.ts';

// SQLite hands out new objects on each read, so a caller that keeps or edits a row never touches
// the store's own rows; each read here works on a copy to match.
export function buildMemoryReader(getLiveTables: () => MemoryTables): StoreReader {
  const getTables = () => structuredClone(getLiveTables());

  const buildViews = (now: Instant, rules: ItemRules): ItemWithLevers[] =>
    buildItemViews(toItemSetRows(getTables()), now, rules);

  return {
    readSnapshot: (now, rules) => {
      const tables = getTables();
      const open = buildViews(now, rules).filter((item) => isOpen(item));

      return Promise.resolve({
        storeVersion: tables.outbox.length,
        items: open.map((item) => toItemView(item)),
        relations: sortRelations(tables.relations.filter((row) => row.removedAt === null)),
        levers: open
          .flatMap((item) => item.levers)
          .toSorted((first, second) => first.seq - second.seq),
        limits: collectMemoryLimitFills(tables),
        wakes: collectWakes(tables.attempts),
      });
    },
    readItemIdByRef: (ref) =>
      Promise.resolve(getTables().items.find((item) => item.ref === ref)?.id ?? null),
    readItemRef: (id) =>
      Promise.resolve(getTables().items.find((item) => item.id === id)?.ref ?? null),
    readItem: (id, now, rules) => {
      const item = buildViews(now, rules).find((view) => view.id === id);
      const view = item === undefined ? null : toItemView(item);

      return Promise.resolve(view);
    },
    readItemDetail: (id, now, rules) => {
      const tables = getTables();
      const item = buildViews(now, rules).find((view) => view.id === id);

      if (item === undefined) {
        return Promise.resolve(null);
      }

      const attempts = sortAttempts(tables.attempts.filter((attempt) => attempt.item === id));

      const attemptIds = new Set(attempts.map((attempt) => attempt.id));

      const relations = sortRelations(
        tables.relations.filter(
          (row) => row.removedAt === null && (row.source === id || row.target === id),
        ),
      );

      const detail: ItemDetailRows = {
        item,
        attempts,
        relations,
        evidence: sortEvidence(tables.evidence.filter((row) => attemptIds.has(row.attempt))),
        pullRequests: sortPullRequests(
          tables.pull_requests.filter((row) => attemptIds.has(row.attempt)),
        ),
        shipped: sortShipped(tables.item_shipped.filter((row) => row.itemId === id)),
        notes: tables.notes
          .filter((note) => note.item === id)
          .toSorted((first, second) => first.seq - second.seq),
        revisions: tables.outbox
          .filter((fact) => fact.entity === `boxxy:item:${id}` && fact.type === 'boxxy.item.edited')
          .toSorted((first, second) => first.seq - second.seq)
          .map((fact) => buildItemRevision(fact)),
        transcripts: attempts.flatMap((attempt) =>
          tables.attempt_transcripts.filter((row) => row.attempt === attempt.id),
        ),
      };

      return Promise.resolve(detail);
    },
    listItems: (filter, now, rules) =>
      Promise.resolve(
        buildViews(now, rules).filter(
          (item) =>
            (filter.state === undefined || item.derived.state === filter.state) &&
            (filter.repo === undefined || item.repo === filter.repo),
        ),
      ),
    listLiveRelations: (type) =>
      Promise.resolve(
        sortRelations(
          getTables().relations.filter((row) => row.type === type && row.removedAt === null),
        ),
      ),
    listOpenItems: (repo, kinds, now, rules) =>
      Promise.resolve(
        buildViews(now, rules)
          .filter((item) => kinds.includes(item.kind) && item.repo === repo && isOpen(item))
          .map((item) => toItemView(item)),
      ),
    readLastLeaseGen: (item, phase) => {
      const gens = getTables()
        .leases.filter((lease) => lease.item === item && lease.phase === phase)
        .map((lease) => lease.gen);

      return Promise.resolve(Math.max(0, ...gens));
    },
    readAttempt: (id) =>
      Promise.resolve(getTables().attempts.find((attempt) => attempt.id === id) ?? null),
    listEvidence: (attempt) =>
      Promise.resolve(sortEvidence(getTables().evidence.filter((row) => row.attempt === attempt))),
    listAttemptNotes: (attempt) =>
      Promise.resolve(
        getTables()
          .attempt_notes.filter((row) => row.attempt === attempt)
          .toSorted((first, second) => first.seq - second.seq),
      ),
    listItemAttempts: (item) =>
      Promise.resolve(
        sortAttempts(getTables().attempts.filter((attempt) => attempt.item === item)),
      ),
    listLiveAttempts: () =>
      Promise.resolve(sortAttempts(getTables().attempts.filter((attempt) => !isSettled(attempt)))),
    listStrayAttempts: (since) =>
      Promise.resolve(
        sortAttempts(
          getTables().attempts.filter(
            (attempt) =>
              attempt.strayedAt !== null &&
              attempt.strayedAt >= since &&
              attempt.sessionStoppedAt === null,
          ),
        ),
      ),
    readCapacityRefusals: () => {
      const tables = getTables();

      const [started] = tables.attempts
        .filter((attempt) => attempt.atcSession !== null && attempt.startedAt !== null)
        .toSorted((first, second) => (second.startedAt ?? 0) - (first.startedAt ?? 0));

      // a refusal of the same tick as the spawn still counts
      const isAfterSpawn = (refusal: CapacityRefusalRow): boolean =>
        started === undefined || refusal.at >= (started.startedAt ?? 0);

      const [latest] = tables.capacity_refusals.toSorted(
        (first, second) => second.at - first.at || compareText(second.id, first.id),
      );

      return Promise.resolve({
        latest:
          latest === undefined
            ? null
            : { attempt: latest.attempt, at: latest.at, refusal: latest.refusal },
        count: tables.capacity_refusals.filter((refusal) => isAfterSpawn(refusal)).length,
      });
    },
    listSucceededAttemptsWithoutPullRequest: () => {
      const tables = getTables();

      const linked = new Set(tables.pull_requests.map((row) => row.attempt));

      return Promise.resolve(
        sortAttempts(
          tables.attempts.filter(
            (attempt) =>
              attempt.state === 'succeeded' && attempt.worker !== 'skip' && !linked.has(attempt.id),
          ),
        ),
      );
    },
    findAttemptBySession: (session) =>
      Promise.resolve(
        sortAttempts(getTables().attempts).findLast((attempt) => attempt.atcSession === session) ??
          null,
      ),
    listSessionAttempts: (session) =>
      Promise.resolve(
        sortAttempts(getTables().attempts.filter((attempt) => attempt.atcSession === session)),
      ),
    readAttemptTranscript: (attempt) =>
      Promise.resolve(
        getTables().attempt_transcripts.find((row) => row.attempt === attempt) ?? null,
      ),
    findAttemptByAgentSession: (session) => {
      const tables = getTables();

      const bound = new Set(
        tables.attempt_sessions
          .filter((row) => row.agentSession === session)
          .map((row) => row.attempt),
      );

      return Promise.resolve(
        sortAttempts(tables.attempts).findLast((attempt) => bound.has(attempt.id))?.id ?? null,
      );
    },
    findSessionByCaller: (caller) => {
      const sessions = collectLatestBySession(getTables().attempts)
        .filter((latest) => isDeepStrictEqual(latest.attempt.caller, caller))
        .map((latest) => latest.session);

      if (sessions.length > 1) {
        return Promise.resolve('ambiguous');
      }

      return Promise.resolve(sessions[0] ?? null);
    },
    readPullRequestRow: (ref) =>
      Promise.resolve(
        getTables().pull_requests.find(
          (row) => row.repo === ref.repo && row.number === ref.number,
        ) ?? null,
      ),
    listWatchedPullRequests: () =>
      Promise.resolve(
        sortPullRequests(getTables().pull_requests.filter((row) => row.state === 'open')),
      ),
    listLimits: () => Promise.resolve(collectMemoryLimitFills(getTables())),
    listLimitSeats: () => {
      const held = getTables().limit_seats.filter((seat) => seat.releasedAt === null);

      return Promise.resolve(
        held.toSorted(
          (first, second) =>
            compareText(first.limit, second.limit) || compareText(first.attempt, second.attempt),
        ),
      );
    },
    listShipped: (item) =>
      Promise.resolve(sortShipped(getTables().item_shipped.filter((row) => row.itemId === item))),
    listWaitNoticeMarks: () =>
      Promise.resolve(
        getTables().wait_notices.toSorted(
          (first, second) =>
            first.noticedAt - second.noticedAt || compareText(first.itemId, second.itemId),
        ),
      ),
    listItemNotes: (item) =>
      Promise.resolve(
        getTables()
          .notes.filter((note) => note.item === item)
          .toSorted((first, second) => first.seq - second.seq),
      ),
    listUnsentNotices: (limit) =>
      Promise.resolve(
        getTables()
          .notices.filter((notice) => notice.sentAt === null)
          .toSorted((first, second) => first.id - second.id)
          .slice(0, limit),
      ),
    listNoticesDue: (now, limit) =>
      Promise.resolve(
        getTables()
          .notices.filter((notice) => notice.sentAt === null && notice.nextTryAt <= now)
          .toSorted((first, second) => first.nextTryAt - second.nextTryAt || first.id - second.id)
          .slice(0, limit),
      ),
    listKeptSessions: () => {
      const kept = sortItems(getTables().items).flatMap((item) =>
        item.keptSession === null ? [] : [{ item: item.id, kept: item.keptSession }],
      );

      return Promise.resolve(
        kept.toSorted((first, second) => first.kept.keptAt - second.kept.keptAt),
      );
    },
    listSessionsToForget: (strayedBefore) => {
      const tables = getTables();

      const kept = new Set(
        tables.items.flatMap((item) =>
          item.keptSession === null ? [] : [item.keptSession.atcSession],
        ),
      );

      const latest = collectLatestBySession(tables.attempts)
        .filter((entry) => !kept.has(entry.session))
        .map((entry) => entry.attempt);

      const sessionless = tables.attempts.filter(
        (attempt) =>
          attempt.atcSession === null &&
          attempt.strayedAt !== null &&
          attempt.sessionStoppedAt === null &&
          attempt.strayedAt < strayedBefore,
      );

      return Promise.resolve(
        sortAttempts([...latest, ...sessionless]).filter(
          (attempt) =>
            attempt.sessionForgottenAt === null &&
            (attempt.strayedAt === null ||
              attempt.sessionStoppedAt !== null ||
              attempt.strayedAt < strayedBefore) &&
            (attempt.state === 'succeeded' || attempt.state === 'failed'),
        ),
      );
    },
    readRunner: (id) => Promise.resolve(getTables().runners.find((row) => row.id === id) ?? null),
    readNoticeSession: () => Promise.resolve(getTables().notice_session),
    readUnsentFacts: (limit) =>
      Promise.resolve(
        getTables()
          .outbox.filter((fact) => fact.sentAt === null && fact.parkedAt === null)
          .slice(0, limit),
      ),
    readOutboxCounts: () => {
      const waiting = getTables().outbox.filter((fact) => fact.sentAt === null);
      const unsent = waiting.filter((fact) => fact.parkedAt === null);

      return Promise.resolve({
        unsent: unsent.length,
        parked: waiting.length - unsent.length,
        oldestUnsentAt: findOldestAt(unsent),
      });
    },
    readItemBehind: (item) => {
      const behind = getTables().outbox.filter(
        (fact) => fact.sentAt === null && fact.entity === `boxxy:item:${item}`,
      );

      return Promise.resolve({ facts: behind.length, oldestAt: findOldestAt(behind) });
    },
  };
}

function toItemSetRows(tables: MemoryTables): ItemSetRows {
  return {
    items: sortItems(tables.items),
    relations: tables.relations.filter((relation) => relation.removedAt === null),
    levers: tables.levers.toSorted((first, second) => first.seq - second.seq),
    attempts: sortAttempts(tables.attempts),
    liveLeases: tables.leases.filter((lease) => lease.releasedAt === null),
    pullRequests: tables.pull_requests,
    shipped: tables.item_shipped,
  };
}

function sortItems(items: readonly ItemRow[]): ItemRow[] {
  return items.toSorted(
    (first, second) => first.filedAt - second.filedAt || compareText(first.id, second.id),
  );
}

// two attempts claimed in one millisecond stay in the order they were written, as the SQLite
// store's row order keeps them
function sortAttempts(attempts: readonly AttemptRow[]): AttemptRow[] {
  return attempts.toSorted((first, second) => first.claimedAt - second.claimedAt);
}

function isOpen(item: ItemView): boolean {
  return item.derived.state !== 'done' && item.derived.state !== 'archived';
}

function toItemView(item: ItemWithLevers): ItemView {
  const { levers: _levers, ...view } = item;

  return view;
}

function sortRelations(relations: readonly RelationRow[]): RelationRow[] {
  return relations.toSorted(
    (first, second) =>
      first.addedAt - second.addedAt ||
      compareText(first.source, second.source) ||
      compareText(first.target, second.target),
  );
}

function collectWakes(attempts: readonly AttemptRow[]): Wake[] {
  const wakes = sortAttempts(attempts).flatMap((attempt) =>
    attempt.state === 'sleeping' && attempt.wakeRequestedAt !== null && attempt.pool !== null
      ? [
          {
            attempt: attempt.id,
            item: attempt.item,
            phase: attempt.phase,
            pool: attempt.pool,
            fields: attempt.fields,
            requestedAt: attempt.wakeRequestedAt,
          },
        ]
      : [],
  );

  return wakes.toSorted((first, second) => first.requestedAt - second.requestedAt);
}

function sortEvidence(rows: readonly EvidenceRow[]): EvidenceRow[] {
  return rows.toSorted(
    (first, second) => first.at - second.at || compareText(first.factId, second.factId),
  );
}

function sortPullRequests(rows: readonly PullRequestRow[]): PullRequestRow[] {
  return rows.toSorted(
    (first, second) => compareText(first.repo, second.repo) || first.number - second.number,
  );
}

function sortShipped(rows: readonly ItemShipped[]): ItemShipped[] {
  return rows.toSorted(
    (first, second) => first.seenAt - second.seenAt || compareText(first.commit, second.commit),
  );
}

function isSettled(attempt: AttemptRow): boolean {
  return attempt.state === 'succeeded' || attempt.state === 'failed';
}

interface LatestOfSession {
  readonly session: AtcSessionId;
  readonly attempt: AttemptRow;
}

// the latest attempt of each atc session, in the order of those attempts
function collectLatestBySession(attempts: readonly AttemptRow[]): LatestOfSession[] {
  const latest = new Map<AtcSessionId, AttemptRow>();

  for (const attempt of sortAttempts(attempts)) {
    if (attempt.atcSession !== null) {
      latest.set(attempt.atcSession, attempt);
    }
  }

  return sortAttempts([...latest.values()]).flatMap((attempt) =>
    attempt.atcSession === null ? [] : [{ session: attempt.atcSession, attempt }],
  );
}

function findOldestAt(facts: readonly OutboxFact[]): Instant | null {
  return facts.toSorted((first, second) => first.at - second.at).at(0)?.at ?? null;
}
