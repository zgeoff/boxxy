import { z } from 'zod';
import type { ErrorFamily } from './types.ts';

// Each error a procedure declares, keyed by its code. The data schema fills `next` and `family`
// with their defaults, so a server that throws the error with no data still sends both.
export const declaredErrors = {
  call_refused: buildErrorMapItem('refused', 'The server refused the call.', 'boxxy --help'),
  item_not_found: buildErrorMapItem('refused', 'No item has that key.', 'boxxy item list'),
  item_ended: buildErrorMapItem('refused', 'The item has ended.', 'boxxy item list'),
  fields_refused: buildErrorMapItem(
    'usage',
    "The item type's schema refuses the fields, or the fields hold a body key, whose text belongs in the top-level body.",
    'boxxy item file --help',
  ),
  message_unknown: buildErrorMapItem(
    'usage',
    "The item's flow receives no message of that name.",
    'boxxy item send --help',
  ),
  message_refused: buildErrorMapItem(
    'usage',
    "The flow's schema for the message refuses the value.",
    'boxxy item send --help',
  ),
  run_not_found: buildErrorMapItem(
    'refused',
    'The item has no run under that key.',
    'boxxy why --help',
  ),
  key_not_used_up: buildErrorMapItem(
    'refused',
    'The item is not held on that key, so the run needs no retry.',
    'boxxy why --help',
  ),
  build_failed: buildErrorMapItem('usage', 'The deployment files fail to build.', 'boxxy check'),
  draft_refused: buildErrorMapItem(
    'refused',
    'The draft fails the build or the check.',
    'boxxy check',
  ),
  draft_limit_reached: buildErrorMapItem(
    'refused',
    'The server already holds 20 drafts, the most it loads.',
    'boxxy draft list',
  ),
  draft_not_found: buildErrorMapItem(
    'refused',
    'No draft has that id, or the draft has expired.',
    'boxxy draft put',
  ),
  try_key_not_wanted: buildErrorMapItem(
    'refused',
    "The draft's flow does not ask for a run under that key after the copied history.",
    'boxxy history pull --help',
  ),
  try_key_continues: buildErrorMapItem(
    'refused',
    "The run at that key continues another run's session, which a copy can't carry.",
    'boxxy try --help',
  ),
  auth_not_configured: buildErrorMapItem(
    'unavailable',
    'This server runs without a public door.',
    'boxxy --help',
  ),
  client_name_taken: buildErrorMapItem(
    'refused',
    'A client already has that name.',
    'boxxy auth clients list',
  ),
  client_refused: buildErrorMapItem(
    'usage',
    "The public door refuses the client's name or redirect URIs.",
    'boxxy auth clients add --help',
  ),
  door_token_refused: buildErrorMapItem(
    'refused',
    "A token the public door issued can't manage the door's sign-in. Call with the install's owner token.",
    'boxxy --help',
  ),
  owner_only: buildErrorMapItem(
    'refused',
    "Only the owner manages the public door's sign-in.",
    'boxxy --help',
  ),
  version_refused: buildErrorMapItem(
    'refused',
    'The commit fails the build or the check.',
    'boxxy check',
  ),
};

function buildErrorMapItem(family: ErrorFamily, message: string, next: string) {
  const data = z.object({
    next: z.string().default(next),
    family: z.literal(family).default(family),
    file: z.string().optional(),
    line: z.number().int().optional(),
  });

  // oRPC marks an error whose data fails its schema as undeclared, and a server may send no data.
  return { message, data: data.prefault({}) };
}
