import type { BoxxyClient } from '@boxxy/contract';
import { match } from 'ts-pattern';
import { buildErrorResult } from '../cli/build-answer-result.ts';
import { exitCodes } from '../constants.ts';
import type { CLIDeps, CLIResult, Command } from '../types.ts';

export const transcriptCommands: readonly Command[] = [
  {
    path: ['attempt', 'transcript'],
    procedure: 'attempt.transcript',
    summary:
      "Prints an attempt's saved session transcript as JSON lines: a header with atc's session record, then each message the attempt wrote, oldest first.",
    options: {},
    run: (call) => writeTranscript(call.client, call.deps, call.args.positional(0, 'attempt')),
  },
];

// the most rows the server answers a page
const pageLimit = 500;

type TranscriptPage = Awaited<ReturnType<BoxxyClient['attempt']['transcript']>>;

// Prints each page as it arrives, so the CLI never holds the whole transcript. A read that fails
// part way leaves the pages already printed, and exits with the error.
async function writeTranscript(
  client: BoxxyClient,
  deps: CLIDeps,
  attempt: string,
): Promise<CLIResult> {
  let cursor: string | undefined;

  for (;;) {
    const page: TranscriptPage = await client.attempt.transcript({
      attempt,
      limit: pageLimit,
      ...(cursor === undefined ? {} : { cursor }),
    });

    if (page.state !== 'saved') {
      return describeUnsaved(page, attempt);
    }

    const header = cursor === undefined ? [page.header] : [];
    const lines = [...header, ...page.rows].map((line) => `${JSON.stringify(line)}\n`);

    await deps.writeStdout(lines.join(''));

    if (page.next === null) {
      return { exitCode: exitCodes.ok, stdout: '', stderr: '' };
    }

    cursor = page.next;
  }
}

function describeUnsaved(
  page: Exclude<TranscriptPage, { readonly state: 'saved' }>,
  attempt: string,
): CLIResult {
  return match(page)
    .with({ state: 'missing' }, (missing) =>
      buildErrorResult(
        `the transcript of attempt ${attempt} is missing: ${missing.error ?? 'no reason recorded'}`,
      ),
    )
    .with({ state: 'not-saved' }, () =>
      buildErrorResult(
        `the transcript of attempt ${attempt} is saved once boxxy forgets its session; try again later`,
        exitCodes.retryLater,
      ),
    )
    .exhaustive();
}
