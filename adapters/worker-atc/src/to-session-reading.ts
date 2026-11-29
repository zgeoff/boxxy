import type { Attention, Instant, SessionReading } from '@boxxy/model';
import { brandSchemas } from '@boxxy/model';
import { match } from 'ts-pattern';
import { findCallerIdentity } from './find-caller-identity.ts';
import type { AtcSession, AtcSessionRead } from './types.ts';

// atc lists a session as `exited` whenever its agent process is not running, a process asleep
// inside its host included, so the reading comes from the harness layer of the lifecycle.
export function toSessionReading(read: AtcSessionRead): SessionReading {
  const session = read.session;
  const atcSession = brandSchemas.atcSessionId.parse(session.id);

  const agentSession =
    session.agentSessionID === undefined
      ? null
      : brandSchemas.agentSessionId.parse(session.agentSessionID);

  return (
    match(session.lifecycle.harness)
      .returnType<SessionReading>()
      .with('running', () => ({
        kind: 'running',
        atcSession,
        agentSession,
        caller: findCallerIdentity(session),
        attention: toAttention(session.state),
        lastActivityAt: toInstant(Math.max(read.lastActivityAt, session.lastAttachedAt)),
        lastOwnerAt: toInstant(session.lastAttachedAt),
        usageLimitResetsAt: findUsageLimitResetsAt(),
      }))

      // `desired` is `run` only when the host slept by itself, with nobody asking
      .with('suspended', () => ({
        kind: 'suspended',
        atcSession,
        agentSession,
        asked: session.lifecycle.desired !== 'run',
      }))
      .with('exited', () => ({
        kind: 'ended',
        atcSession,
        agentSession,
        exitDetail: toExitDetail(session.lastMsg),
      }))
      .exhaustive()
  );
}

// `idle` and `done` wait for a prompt. `error` reads as `blocked`, as a failed turn did when atc
// listed it as `needs_you`. `exited` never comes with a running process, and reads as working.
function toAttention(state: AtcSession['state']): Attention {
  return match(state)
    .returnType<Attention>()
    .with('working', 'exited', () => 'working')
    .with('blocked', 'error', () => 'needs-input')
    .with('done', 'idle', () => 'turn-ended')
    .exhaustive();
}

function toInstant(timeMs: number): Instant {
  return brandSchemas.instant.parse(timeMs);
}

// atc reports no usage limit yet, so no session reads as stopped at the limit. When atc gives the
// limit and its reset time, this is the one place that maps them to the reading (v1-open.md).
function findUsageLimitResetsAt(): Instant | null {
  return null;
}

const exitDetailMaxChars = 200;

// atc's `lastMsg`, cut to `exitDetailMaxChars` with an ellipsis; no text reads as null
function toExitDetail(lastMsg: string | undefined): string | null {
  if (lastMsg === undefined || lastMsg === '') {
    return null;
  }

  const chars = Array.from(new Intl.Segmenter().segment(lastMsg), (part) => part.segment);

  return chars.length <= exitDetailMaxChars
    ? lastMsg
    : `${chars.slice(0, exitDetailMaxChars - 1).join('')}…`;
}
