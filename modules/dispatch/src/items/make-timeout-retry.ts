import { maxEvaluationTimeouts } from '../constants.ts';

// A loaded host can time out an evaluator request with nothing wrong in the deployment, so a filing
// sends one again. Its requests share one count of timeouts, so a filing that sends several
// requests retries no more than a filing that sends one.
export function makeTimeoutRetry() {
  let timeouts = 0;

  return async <Answer>(
    send: () => Promise<Answer>,
    isAnswerTimedOut: (answer: Answer) => boolean,
  ): Promise<Answer> => {
    let answer = await send();

    while (isAnswerTimedOut(answer)) {
      timeouts += 1;

      if (timeouts >= maxEvaluationTimeouts) {
        return answer;
      }

      answer = await send();
    }

    return answer;
  };
}
