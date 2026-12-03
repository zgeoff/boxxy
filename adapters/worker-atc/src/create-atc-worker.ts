import type {
  AtcSessionId,
  AttemptRow,
  GitSource,
  SessionReading,
  SpawnRequest,
  StartOutcome,
  TranscriptRow,
  WorkerKind,
} from '@boxxy/model';
import { brandSchemas, sessionRecordSchema } from '@boxxy/model';
import { buildRefusal } from './build-refusal.ts';
import { findCallerIdentity } from './find-caller-identity.ts';
import { isFolderTrusted } from './is-folder-trusted.ts';
import { AtcCallError } from './mcp/atc-call-error.ts';
import { transcriptPageMaxRows } from './mcp/atc-tool-results.ts';
import { pickRefusalCause } from './pick-refusal-cause.ts';
import { toSessionReading } from './to-session-reading.ts';
import type {
  AgentScope,
  AtcClient,
  AtcSession,
  AtcSessionRead,
  AtcSpawnPlace,
  AtcTranscriptPage,
} from './types.ts';

interface AtcWorkerInput {
  readonly client: AtcClient;

  // by worker target: the folders that the agent on the target trusts, each with its subfolders
  readonly trustedFolders: Readonly<Record<string, readonly string[]>>;

  // the configured git sources with a `credentialRef`; a spawn sends a variable name only with the
  // URL that the configuration pairs it with, whatever the attempt row holds
  readonly credentialSources: readonly GitSource[];

  // the server config's `spawn.agents`: a listed agent runs only the phases, and in the repos, that
  // its entry names
  readonly agents: Readonly<Record<string, AgentScope>>;
}

// The worker port on atc. Every call reaches atc through the client; a refusal that carries an atc
// code answers `refused`, and a call that got no atc answer answers `unknown`.
export function createAtcWorker(input: AtcWorkerInput): WorkerKind {
  const client = input.client;

  // a spawn whose answer was lost leaves the attempt with no session, which carries its spawn name
  const readSessionID = async (attempt: AttemptRow): Promise<AtcSessionId | null> => {
    if (attempt.atcSession !== null) {
      return attempt.atcSession;
    }

    const listed = await client.listSessions();

    return findNamedSession(listed.sessions, `boxxy/${attempt.id}`);
  };

  const readSession = async (session: AtcSessionId): Promise<SessionReading> => {
    try {
      const read = await client.readSession(session);

      return toSessionReading(read);
    } catch (error) {
      if (isAtcRefusal(error, 'no_such_session')) {
        return { kind: 'absent' };
      }

      throw error;
    }
  };

  // wakes a stopped session; a session that runs already answers as it is
  const resumeSession = async (session: AtcSessionId): Promise<StartOutcome> => {
    try {
      const read = await client.readSession(session);

      if (read.session.lifecycle.harness === 'running') {
        return toStarted(read.session);
      }

      await client.adoptSession(session);

      const adopted = await client.readSession(session);

      return toStarted(adopted.session);
    } catch (error) {
      return toStartFailure(error);
    }
  };

  return {
    start: async (request) => {
      if (!isAgentScoped(input.agents, request)) {
        return buildOwnRefusal('agent_not_scoped', 'agent not scoped');
      }

      // with a git source, atc verifies the clone and trusts that clone alone
      if (
        'cwd' in request &&
        !isFolderTrusted(input.trustedFolders[request.target] ?? [], request.cwd)
      ) {
        return buildOwnRefusal('folder_not_trusted', 'worker folder not trusted');
      }

      if ('source' in request && !isCredentialConfigured(input.credentialSources, request.source)) {
        return buildOwnRefusal(
          'git_credential_not_configured',
          'git source credential not configured',
        );
      }

      try {
        const session = await client.spawnSession({
          target: request.target,
          ...toSpawnPlace(request),
          name: request.name,
          prompt: request.prompt,
          agent: request.agent,
          model: request.model,
          effort: request.effort,
          idempotencyKey: request.idempotencyKey,
        });

        return toStarted(session);
      } catch (error) {
        // after a daemon restart, a keyed spawn that ran answers this until the fleet restore
        // lists its session
        if (isAtcRefusal(error, 'no_such_session')) {
          return { kind: 'unknown', reason: 'the spawn ran, and its session is not listed yet' };
        }

        return toStartFailure(error);
      }
    },
    reconcile: async (attempt) => {
      const session = await readSessionID(attempt);

      return session === null ? { kind: 'absent' } : readSession(session);
    },
    suspend: async (attempt, ifIdleSince) => {
      try {
        const session = await readSessionID(attempt);

        if (session === null) {
          return { kind: 'refused', reason: 'no such session' };
        }

        const read = await client.readSession(session);

        const reading = toSessionReading(read);

        if (reading.kind !== 'running') {
          return { kind: 'suspended' };
        }

        if (ifIdleSince !== null && reading.lastActivityAt > ifIdleSince) {
          return { kind: 'active' };
        }

        await client.stopSession(session);

        return { kind: 'suspended' };
      } catch (error) {
        return toCallFailure(error);
      }
    },
    resume: async (attempt) => {
      try {
        const session = await readSessionID(attempt);

        return session === null
          ? buildOwnRefusal('no_such_session', 'no such session')
          : await resumeSession(session);
      } catch (error) {
        return toStartFailure(error);
      }
    },
    stop: async (attempt) => {
      try {
        const session = await readSessionID(attempt);

        if (session === null) {
          return { kind: 'absent' };
        }

        await client.stopSession(session);

        return { kind: 'stopped' };
      } catch (error) {
        return isAtcRefusal(error, 'no_such_session') ? { kind: 'absent' } : toCallFailure(error);
      }
    },
    forget: async (session) => {
      try {
        // atc refuses a forget of a live session, so a forget never stops one that runs
        const first = await client.forgetSession({ session });

        // a target that destroys its hosts answers a confirm token first, for a second call
        if ('confirmToken' in first) {
          await client.forgetSession({ session, confirmToken: first.confirmToken });
        }

        return { kind: 'forgotten' };
      } catch (error) {
        return isAtcRefusal(error, 'no_such_session') ? { kind: 'absent' } : toCallFailure(error);
      }
    },
    resumeKept: async (kept, request) => {
      if (!isAgentScoped(input.agents, request)) {
        return buildOwnRefusal('agent_not_scoped', 'agent not scoped');
      }

      const woken = await resumeSession(kept.atcSession);

      if (woken.kind !== 'started') {
        return woken;
      }

      try {
        await client.sendMessage({
          session: kept.atcSession,
          text: request.prompt,
          idempotencyKey: request.idempotencyKey,
        });

        return woken;
      } catch (error) {
        // the claim spawns a fresh session in its place, so the kept one must not run on
        try {
          await client.stopSession(kept.atcSession);
        } catch (stopError) {
          // the kept session may still run, so no fresh spawn may start beside it
          return { kind: 'unknown', reason: toCallFailure(stopError).reason };
        }

        return toStartFailure(error);
      }
    },
    readTranscript: async (session) => {
      let first: AtcTranscriptPage;

      try {
        first = await client.readTranscript({ session, limit: transcriptPageMaxRows });
      } catch (error) {
        if (isAtcRefusal(error, 'no_such_session')) {
          return { kind: 'absent' };
        }

        // atc reads the transcripts of Claude and Claude-compatible agents only
        if (isAtcRefusal(error, 'unsupported')) {
          return { kind: 'unsupported', reason: toCallFailure(error).reason };
        }

        throw error;
      }

      return { kind: 'read', rows: readLaterPages(client, session, first) };
    },
    readSessionRecord: async (session) => {
      let read: AtcSessionRead;

      try {
        read = await client.readSession(session);
      } catch (error) {
        if (isAtcRefusal(error, 'no_such_session')) {
          return { kind: 'absent' };
        }

        throw error;
      }

      const parsed = sessionRecordSchema.nullable().safeParse(read.sessionRecord ?? null);

      if (!parsed.success) {
        throw new AtcCallError(
          'malformed_answer',
          'atc answered atc_session_get with a session record boxxy cannot read',
        );
      }

      return { kind: 'read', record: parsed.data };
    },
  };
}

// the latest session with the name
function findNamedSession(sessions: readonly AtcSession[], name: string): AtcSessionId | null {
  const latest = sessions
    .filter((session) => session.name === name)
    .toSorted((left, right) => right.createdAt - left.createdAt)
    .at(0);

  return latest === undefined ? null : brandSchemas.atcSessionId.parse(latest.id);
}

function isAtcRefusal(error: unknown, code: string): boolean {
  return error instanceof AtcCallError && error.code === code;
}

function toStarted(session: AtcSession): StartOutcome {
  return {
    kind: 'started',
    atcSession: brandSchemas.atcSessionId.parse(session.id),
    agentSession:
      session.agentSessionID === undefined
        ? null
        : brandSchemas.agentSessionId.parse(session.agentSessionID),
    caller: findCallerIdentity(session),
  };
}

function toStartFailure(error: unknown): StartOutcome {
  const failure = toCallFailure(error);

  if (failure.kind === 'unknown' || !(error instanceof AtcCallError)) {
    return { kind: 'unknown', reason: failure.reason };
  }

  return {
    kind: 'refused',
    cause: pickRefusalCause(error),
    reason: formatRefusalReason(error),
    refusal: buildRefusal(error),
  };
}

// atc may or may not have run a call it answers `outcome_unknown` or `idempotency_key_unknown`
function toCallFailure(error: unknown): {
  readonly kind: 'refused' | 'unknown';
  readonly reason: string;
} {
  if (!(error instanceof AtcCallError)) {
    return { kind: 'unknown', reason: error instanceof Error ? error.message : String(error) };
  }

  const reason = `${error.code}: ${error.message}`;
  const unknown = error.code === 'outcome_unknown' || error.code === 'idempotency_key_unknown';

  return { kind: unknown ? 'unknown' : 'refused', reason };
}

// `<code> (<problem>): <message>`. atc writes its text as `<code>: <message>`, so the code is not
// repeated.
function formatRefusalReason(error: AtcCallError): string {
  const refusal = buildRefusal(error);

  return refusal.problem === null
    ? `${refusal.code}: ${refusal.message}`
    : `${refusal.code} (${refusal.problem}): ${refusal.message}`;
}

// An agent that `spawn.agents` doesn't list runs anywhere. A listed agent runs the request only
// when the request's phase is in its phases and its repo is in its repos, or it names no repos.
function isAgentScoped(
  agents: Readonly<Record<string, AgentScope>>,
  request: SpawnRequest,
): boolean {
  const scope = Object.hasOwn(agents, request.agent) ? agents[request.agent] : undefined;

  if (scope === undefined) {
    return true;
  }

  return (
    scope.phases.includes(request.phase) &&
    (scope.repos === undefined || scope.repos.includes(request.repo))
  );
}

// A refusal that boxxy makes before it calls atc, or for a session atc does not list. `code` is
// boxxy's own, or atc's code for the same answer.
function buildOwnRefusal(code: string, reason: string): StartOutcome {
  return {
    kind: 'refused',
    cause: 'other',
    reason,
    refusal: { code, problem: null, message: reason },
  };
}

function isCredentialConfigured(configured: readonly GitSource[], source: GitSource): boolean {
  const credential = source.credentialRef;

  return (
    credential === undefined ||
    configured.some(
      (entry) => entry.url === source.url && entry.credentialRef?.name === credential.name,
    )
  );
}

// A folder on the target as `cwd`, or a git source as atc's workspace with no `cwd`, so that atc
// picks the folder and the session's `cwd` holds it
function toSpawnPlace(request: SpawnRequest): AtcSpawnPlace {
  if ('cwd' in request) {
    return { cwd: request.cwd };
  }

  const source = request.source;

  return {
    workspace: {
      kind: 'git',
      url: source.url,
      ref: source.ref,
      ...(source.credentialRef === undefined
        ? {}
        : { credentialRef: { kind: 'env', name: source.credentialRef.name } }),
    },
    trustClonedWorkspace: true,
  };
}

// A session's log at 200 rows a page; past this many pages atc is taken to page without end.
const transcriptMaxPages = 50_000;

// The rows of the first page, then of each later page as the caller asks for it, so no more than
// one page is held at a time. A cursor that does not move on would page without end.
async function* readLaterPages(
  client: AtcClient,
  session: AtcSessionId,
  first: AtcTranscriptPage,
): AsyncGenerator<TranscriptRow> {
  let page = first;
  let sent: string | null = null;

  for (let count = 1; ; count += 1) {
    yield* page.rows;

    if (!page.more || page.rows.length === 0) {
      return;
    }

    if (page.cursor === sent) {
      throw new AtcCallError(
        'malformed_answer',
        'atc answered a transcript cursor that did not move',
      );
    }

    if (count >= transcriptMaxPages) {
      throw new AtcCallError(
        'malformed_answer',
        `atc answered more than ${transcriptMaxPages} transcript pages`,
      );
    }

    sent = page.cursor;

    page = await client.readTranscript({ session, limit: transcriptPageMaxRows, cursor: sent });
  }
}
