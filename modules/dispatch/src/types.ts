// Every time limit of dispatch that the rules file does not hold; the rules' `recovery` block holds the resume and backoff limits.
export interface DispatchTimeouts {
  // `starting` or `reconciling` with no session
  readonly spawnLostMinutes: number;

  // `closing` with a session that does not stop
  readonly closingGiveUpMinutes: number;

  // a `closing` session inside a turn is not stopped before this
  readonly stopGraceSeconds: number;

  // a session that runs on a `sleeping` attempt wakes over the cap this long after its request
  readonly seatlessSeconds: number;

  // agent mode: a session with no activity this long is stopped
  readonly keptSessionHours: number;

  // the most a pool waits after `usage-limit`, and the wait when the reading's reset time is not
  // in the future
  readonly usageLimitBackoffHours: number;

  // how long the runner keeps stopping a stray session
  readonly strayHours: number;

  // the most time cleanup waits on one session's transcript copy, the read and the write together,
  // before it records the transcript missing and forgets the session
  readonly transcriptCopySeconds: number;

  // the least time between two reads of one job, so a waiting merge makes few forge calls
  readonly jobReadSeconds: number;

  // a job's action that got no answer is sent again only this long after its mark
  readonly actRetryMinutes: number;

  // a runner paused this long with an item ready to claim sends the owner one notice
  readonly pausedNoticeHours: number;

  // an item that waits this long at a step with `waits` sends the owner one notice, unless the step
  // sets its own time
  readonly waitNoticeHours: number;
}
