export interface ScriptedSender<Answer> {
  readonly send: () => Promise<Answer>;
  readonly readSendCount: () => number;
}

// A request that answers each send with the script's next answer, rejects a send past the script,
// and counts its sends.
export function createScriptedSender<Answer>(answers: readonly Answer[]): ScriptedSender<Answer> {
  const pending = [...answers];
  let sends = 0;

  return {
    send: () => {
      sends += 1;

      const answer = pending.shift();

      return answer === undefined
        ? Promise.reject(new Error('the request was sent more times than its script answers'))
        : Promise.resolve(answer);
    },
    readSendCount: () => sends,
  };
}
