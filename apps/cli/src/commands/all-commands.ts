import type { Command } from '../types.ts';
import { attemptCommands } from './attempt-commands.ts';
import { authCommands } from './auth-commands.ts';
import { hookCommands } from './hook-commands.ts';
import { itemCommands } from './item-commands.ts';
import { noticesCommands } from './notices-commands.ts';
import { planCommands } from './plan-commands.ts';
import { relationCommands } from './relation-commands.ts';
import { reportCommands } from './report-commands.ts';
import { runnerCommands } from './runner-commands.ts';
import { signoffCommands } from './signoff-commands.ts';
import { transcriptCommands } from './transcript-commands.ts';

// One command for each procedure of the contract.
export const allCommands: readonly Command[] = [
  ...itemCommands,
  ...relationCommands,
  ...planCommands,
  ...signoffCommands,
  ...runnerCommands,
  ...noticesCommands,
  ...authCommands,
  ...reportCommands,
  ...attemptCommands,
  ...transcriptCommands,
  ...hookCommands,
];
