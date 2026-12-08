import { end } from '../engine/evaluate.ts';
import type { Flow } from '../engine/types.ts';

// A rollout parent: file one child item per repo, await every child's end, send one report.
export const rolloutFlow: Flow = {
  name: 'rollout',
  steps: [],
  reports: ['rolledOut'],

  async run(item, _steps, { items, reports }) {
    const repos = item.fields['repos'] as string[];

    const ends = await Promise.all(
      repos.map((repo) =>
        items.file('rollout-child', `${item.key}/${repo}`, {
          title: `Roll out to ${repo}`,
          fields: { repo },
        }),
      ),
    );

    const landed = ends.filter((ended) => ended.reason === 'merged').length;
    reports['rolledOut']!.send('summary', { landed, of: repos.length });
    return end(landed === repos.length ? 'rolled out' : 'partly rolled out');
  },
};
