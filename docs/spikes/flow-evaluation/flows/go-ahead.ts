import { end, hold } from '../engine/evaluate.ts';
import type { Flow } from '../engine/types.ts';

type Built = {
  readonly pullRequest: { readonly repo: string; readonly number: number };
  readonly head: string;
  readonly url: string;
};
type Answer = { readonly head: string; readonly choice: 'merge' | 'stop' };

// The design's land flow, from the reports and messages doc: build, list the changed paths with
// git, ask for a go-ahead when a steering path changed, then merge.
export const goAheadFlow: Flow = {
  name: 'land',
  steps: ['build', 'diff', 'merge'],
  reports: ['goAheadNeeded', 'landed'],

  async run(item, { build, diff, merge }, { reports, messages }) {
    const built = await build!.start('build/1', { spec: item.fields['spec'] });
    if (built.outcome !== 'built') return hold(built.outcome);
    const { pullRequest, head, url } = built.value as Built;

    const changed = await diff!.start(`diff/${head}`, { repo: item.fields['repo'], head });
    if (changed.outcome !== 'listed') return hold(changed.outcome);
    const paths = (changed.value as { paths: string[] }).paths;

    if (paths.some(isSteering)) {
      reports['goAheadNeeded']!.send(`go-ahead/${head}`, {
        url,
        pullRequest,
        head,
        paths,
        reply: 'goAhead',
      });
      let answer = (await messages.next('goAhead')) as Answer;
      // skip an answer about another head, such as one sent before this report
      while (answer.head !== head) {
        answer = (await messages.next('goAhead')) as Answer;
      }
      if (answer.choice === 'stop') return end('stopped');
    }

    const merged = await merge!.start(`merge/${head}`, { pullRequest, heads: [head] });
    if (merged.outcome !== 'merged') return hold(merged.outcome);

    reports['landed']!.send('landed', { url, commit: (merged.value as { commit: string }).commit });
    return end('merged');
  },
};

function isSteering(path: string): boolean {
  return path.startsWith('flows/') || path === 'AGENTS.md';
}
