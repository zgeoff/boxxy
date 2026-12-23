import { cp, mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { probeFolder } from './probe-folder.ts';
import { resolveMirror } from './resolve-mirror.ts';
import { runGit } from './run-git.ts';
import type { GitAccess } from './types.ts';

interface SkillsSource {
  // the repo that holds each skill at `skills/<name>`, such as `acme/skills`
  readonly source: string;
  readonly ref: string;
}

export interface SkillsPluginRequest {
  readonly folder: string;
  readonly skills: readonly string[];
  readonly source: SkillsSource | null;
}

// Builds a local Claude plug-in whose `skills` folder holds each named skill from the source at its
// pin. A skill folder is no Claude plug-in, so the agent can't load the source itself.
export async function createSkillsPlugin(
  git: GitAccess,
  request: SkillsPluginRequest,
): Promise<void> {
  const source = request.source;

  await rm(request.folder, { recursive: true, force: true });
  await mkdir(join(request.folder, '.claude-plugin'), { recursive: true });

  await writeFile(
    join(request.folder, '.claude-plugin', 'plugin.json'),
    JSON.stringify({ name: 'boxxy-skills' }),
  );

  if (request.skills.length === 0 || source === null) {
    return;
  }

  const checkout = await resolveSkillsCheckout(git, source);

  for (const skill of request.skills) {
    const from = join(checkout, 'skills', skill);

    const found = await probeFolder(from);

    if (!found) {
      throw new Error(`the skills source ${source.source} at ${source.ref} has no skill ${skill}`);
    }

    await cp(from, join(request.folder, 'skills', skill), { recursive: true });
  }
}

// The source stays checked out under `root/skills`, one folder per pin. Git fills a folder of another
// name first, so a checkout cut short never passes for a whole one.
function resolveSkillsCheckout(git: GitAccess, source: SkillsSource): Promise<string> {
  const checkout = join(git.root, 'skills', source.source, source.ref);

  return git.withRepoTurn(source.source, async () => {
    const checkedOut = await probeFolder(checkout);

    if (checkedOut) {
      return checkout;
    }

    const mirror = await resolveMirror(git, source.source);

    const partial = `${checkout}.partial`;

    await rm(partial, { recursive: true, force: true });
    await runGit(git, mirror, ['worktree', 'prune']);

    // forced twice, because a git killed part-way leaves its record of the folder locked
    await runGit(git, mirror, [
      'worktree',
      'add',
      '--force',
      '--force',
      '--quiet',
      '--detach',
      partial,
      source.ref,
    ]);

    await rename(partial, checkout);

    return checkout;
  });
}
