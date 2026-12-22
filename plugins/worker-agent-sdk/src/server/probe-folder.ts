import { stat } from 'node:fs/promises';
import { toSettledResult } from '@zgeoff/std';

export async function probeFolder(folder: string): Promise<boolean> {
  const found = await toSettledResult(stat(folder));

  return found.status === 'fulfilled' && found.value.isDirectory();
}
