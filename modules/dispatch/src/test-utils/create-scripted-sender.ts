export interface ScriptedSender<Answer> {
  readonly send: () => Promise<Answer>;
  readonly readSendCount: () => number;
}

// A request that answers each send with the script's next answer, rejects a send past the script,
// and counts its sends.
export function createScriptedSender<Answer>(answers: readonly Answer[]): ScriptedSender<Answer> {
  const replies = answers.map((answer) => () => Promise.resolve(answer));
  let sends = 0;

  return {
    send: () => {
      const reply = replies[sends];

      sends += 1;

      return reply === undefined
        ? Promise.reject(new Error('the request was sent more times than its script answers'))
        : reply();
    },
    readSendCount: () => sends,
  };
}
