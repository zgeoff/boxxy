import type { evidenceKinds } from '../constants.ts';
import type { CurrentAttempt } from './wait-for-attempt.ts';

type EvidenceKindFlag = (typeof evidenceKinds)[number];

// The server records a `verdict` only once CI has finished, and the rules repository's pipeline
// contract tells a builder never to wait for CI, so the guide never offers it. A `check` takes no
// `--observed`, so the guide names it in a line of its own.
const guideKinds: readonly EvidenceKindFlag[] = ['test', 'live-check'];
const ciCheckKind: EvidenceKindFlag = 'check';
const screenshotKind: EvidenceKindFlag = 'live-check';
const measurementKind: EvidenceKindFlag = 'live-check';
const assertedKind: EvidenceKindFlag = 'test';
const logKind: EvidenceKindFlag = 'live-check';
const verdictKind: EvidenceKindFlag = 'live-check';

// The text that the session-start hook adds to the agent's context. A recipe prompt can leave out
// the close-out, and a session that ends without one fails, so the hook names it every time.
export function formatSessionGuide(
  closeOut: Pick<CurrentAttempt['closeOut'], 'phase' | 'outcomes'>,
): string {
  return [
    `boxxy runs this session as one attempt at the ${closeOut.phase} phase.`,
    'Your whole task is in the launch prompt, which carries the ticket. Run `boxxy attempt current` for the attempt ID and the JSON Schema of the close-out body.',
    'Your input is the `input` field of the JSON that `boxxy attempt current` prints: what boxxy gathered for this attempt, such as the acceptance list, the design, a send-back and the pull request.',
    'To find other items of this repo that ask for the same work or overlap yours, run `boxxy attempt list-items --text <word>`, and read one with `boxxy attempt show-item <item>`.',
    'Before any long step, store a progress note with `boxxy attempt note --text <what you did and what is next>`. When this attempt fails, the next attempt reads your notes.',
    'Run any command that may take more than a couple of minutes, such as a full test run, a typecheck or a commit hook, in the background: boxxy fails a session that sends no hook event for its silence limit.',
    `To cite a test or a live check, record it with \`boxxy attempt evidence --kind <${guideKinds.join('|')}> --ref <what you checked> --observed <what you saw>\` and use the ID it prints. \`--observed\` is optional.`,
    '`--ref` takes a test file and name, or the URL or command of a live check. `boxxy attempt close-out` takes no `--ref`: its body cites the ID that `boxxy attempt evidence` printed.',
    `To cite a CI check that proves a line, such as one only CI can run, record it with \`--kind ${ciCheckKind} --ref <check name>\` once the pull request is open. boxxy records it while it runs, and the merge waits for it to pass.`,
    `Close out without waiting for CI. For a \`bun verify\` feature, use \`${verdictKind}\`, with the feature name in \`--ref\` and the verdict that \`bun verify done\` gave on your machine in \`--observed\`.`,
    `For a screenshot, use \`${screenshotKind}\`, with the page or command in \`--ref\` and what it shows in \`--observed\`. For a measurement, use \`${measurementKind}\`, with the command in \`--ref\` and the number and its unit in \`--observed\`, or \`${assertedKind}\` when a test asserts it. A diff is no evidence kind: cite the test or live check that shows what it changes.`,
    `For a log too long for \`--observed\`, such as the raw runs of a benchmark, upload it to a place that outlives this machine. Then use \`${logKind}\`, with the link in \`--ref\` and what the log shows in \`--observed\`.`,
    `Before you end, send the close-out body as JSON on stdin to \`boxxy attempt close-out\`, with one of these outcomes: ${closeOut.outcomes.join(', ')}.`,
    'When it prints problems, fix each one and send it again. The first valid close-out is final.',
    'A session that ends without a valid close-out fails.',
  ].join('\n');
}
