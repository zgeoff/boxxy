import { join } from 'node:path';

export function getSkillsPluginPath(root: string, attemptID: string): string {
  return join(root, 'plugins', attemptID);
}
