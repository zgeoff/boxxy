import { z } from 'zod';
import type { ErrorFamily } from './types.ts';

// Each error a procedure declares, keyed by its code. The data schema fills `next` and `family`
// with their defaults, so a server that throws the error with no data still sends both. `next` is
// the CLI command; the server's MCP handler swaps in the error's `tool`.
export const declaredErrors = {
  call_refused: buildErrorMapItem('refused', 'The server refused the call.', {
    command: 'boxxy --help',
    tool: null,
  }),
  item_not_found: buildErrorMapItem('refused', 'No item has that key.', {
    command: 'boxxy item list',
    tool: 'boxxy_item_list',
  }),
  item_ended: buildErrorMapItem('refused', 'The item has ended.', {
    command: 'boxxy item list',
    tool: 'boxxy_item_list',
  }),
  fields_refused: buildErrorMapItem(
    'usage',
    "The item type's schema refuses the fields, or the fields hold a body key, whose text belongs in the top-level body.",
    { command: 'boxxy item file --help', tool: 'boxxy_item_types' },
  ),
  item_type_unknown: buildErrorMapItem('usage', 'The live version has no item type of that name.', {
    command: 'boxxy item types',
    tool: 'boxxy_item_types',
  }),
  message_unknown: buildErrorMapItem('usage', "The item's flow receives no message of that name.", {
    command: 'boxxy item send --help',
    tool: 'boxxy_item_why',
  }),
  message_refused: buildErrorMapItem(
    'usage',
    "The flow's schema for the message refuses the value.",
    { command: 'boxxy item send --help', tool: 'boxxy_item_why' },
  ),
  run_not_found: buildErrorMapItem('refused', 'The item has no run under that key.', {
    command: 'boxxy why --help',
    tool: 'boxxy_item_why',
  }),
  key_not_used_up: buildErrorMapItem(
    'refused',
    'The item is not held on that key, so the run needs no retry.',
    { command: 'boxxy why --help', tool: 'boxxy_item_why' },
  ),
  build_failed: buildErrorMapItem('usage', 'The deployment files fail to build.', {
    command: 'boxxy check',
    tool: null,
  }),
  draft_refused: buildErrorMapItem('refused', 'The draft fails the build or the check.', {
    command: 'boxxy check',
    tool: 'boxxy_draft_put',
  }),
  draft_limit_reached: buildErrorMapItem(
    'refused',
    'The server already holds 20 drafts, the most it loads.',
    { command: 'boxxy draft list', tool: 'boxxy_draft_list' },
  ),
  draft_not_found: buildErrorMapItem('refused', 'No draft has that id, or the draft has expired.', {
    command: 'boxxy draft put',
    tool: 'boxxy_draft_list',
  }),
  try_key_not_wanted: buildErrorMapItem(
    'refused',
    "The draft's flow does not ask for a run under that key after the copied history.",
    { command: 'boxxy history pull --help', tool: 'boxxy_history_pull' },
  ),
  try_key_continues: buildErrorMapItem(
    'refused',
    "The run at that key continues another run's session, which a copy can't carry.",
    { command: 'boxxy try --help', tool: 'boxxy_try_file' },
  ),
  auth_not_configured: buildErrorMapItem('unavailable', 'This server runs without a public door.', {
    command: 'boxxy --help',
    tool: null,
  }),
  client_name_taken: buildErrorMapItem('refused', 'A client already has that name.', {
    command: 'boxxy auth clients list',
    tool: null,
  }),
  client_refused: buildErrorMapItem(
    'usage',
    "The public door refuses the client's name or redirect URIs.",
    { command: 'boxxy auth clients add --help', tool: null },
  ),
  door_token_refused: buildErrorMapItem(
    'refused',
    "A token the public door issued can't manage the door's sign-in. Call with the install's owner token.",
    { command: 'boxxy --help', tool: null },
  ),
  owner_only: buildErrorMapItem('refused', "Only the owner manages the public door's sign-in.", {
    command: 'boxxy --help',
    tool: null,
  }),
  version_refused: buildErrorMapItem('refused', 'The commit fails the build or the check.', {
    command: 'boxxy check',
    tool: 'boxxy_draft_put',
  }),
};

// The tool is null when no tool the server lists helps an MCP caller.
interface NextStep {
  readonly command: string;
  readonly tool: string | null;
}

function buildErrorMapItem(family: ErrorFamily, message: string, next: NextStep) {
  const data = z.object({
    next: z.string().default(next.command),
    family: z.literal(family).default(family),
    file: z.string().optional(),
    line: z.number().int().optional(),
  });

  // oRPC marks an error whose data fails its schema as undeclared, and a server may send no data.
  return { message, data: data.prefault({}), tool: next.tool };
}
