import { z } from 'zod';
import { postControl } from '../post-control.ts';
import { runBoxxy } from '../run-boxxy.ts';
import type { VerifyContext } from '../verify-context.ts';
import { controlRoutes } from './control-routes.ts';

// A tick claims the current item, and the session's start hook binds the session to the attempt.
// The session stays live, and each later `attempt` or `hook` command of the CLI acts as it.
export async function runSessionStart(
  ctx: VerifyContext,
): Promise<{ attempt: string; phase: string }> {
  const started = await postControl(ctx, controlRoutes.startSession, { queueMinutes: 0 });

  await runBoxxy(ctx, {
    argv: ['hook', 'session-start'],
    stdin: JSON.stringify(started.payload),
    schema: z.unknown(),
  });

  return { attempt: started.attempt, phase: started.phase };
}
