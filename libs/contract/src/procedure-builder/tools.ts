import type { ProcedureName, procedures } from '../constants.ts';
import type { Effect } from '../types.ts';

type ToolEntry<E extends Effect> = E extends 'read'
  ? { readonly description: string }
  : {
      readonly description: string;
      readonly destructive: boolean;
      readonly idempotent: boolean;
    };

// Each procedure's MCP tool: its description, which the CLI's help shows too, and for a write tool
// its hints. An entry's type follows its procedure's effect, so a write tool without both hints
// fails the type check.
export const tools = {
  build: {
    description:
      'Builds the deployment in the working tree, and returns the hash of the bundle the files build to. Use it to see whether the working tree builds before you check it, plan it or put a draft. To see every fault as well, use boxxy_check. It runs on your machine and sends nothing to the server.',
  },
  check: {
    description:
      "Builds the working tree and checks the deployment, and returns the hash of the bundle, every fault of the build and the check, and every report and fact binding of every flow with its reporter. Use it before you plan or put a draft, so you can fix every fault at once. To build only, use boxxy_build. It runs on your machine, and returns a null version when the files don't build.",
  },
  'history.pull': {
    description:
      "Returns an item and its history entries with their values, in sequence order, to save as a test fixture. Use it to test a changed flow against a real item's history. To see why an item is where it is now, use boxxy_item_why.",
  },

  // null: the server refuses every plan, so the procedure gets no MCP tool for a model to call
  'deployment.plan': null,
  'draft.put': {
    description:
      "Builds and checks the deployment's files into a draft, and returns the draft's id, its version hash and when it expires. Use it before you file a try with boxxy_try_file. Pass files as a map from each file's path to its text. It refuses files that fail the build or the check, and the refusal lists each fault of the one that refused them. It refuses a put while the server holds 20 drafts. A draft never changes, and expires 24 hours after the put.",
    destructive: false,
    idempotent: false,
  },
  'draft.list': {
    description:
      "Lists your own drafts that have not expired, each with its id, its version hash and when it expires. Use it to find a draft's id, or when boxxy_draft_put refuses a put because the server holds too many drafts. To put a new draft, use boxxy_draft_put. It never lists another caller's drafts.",
  },
  'try.file': {
    description:
      "Files a try item on a draft, and returns the try's id and the try item's key. Pass type, title and fields to file a new item that runs from its first step, or pass from and at to copy a past item's history up to its first attempt under at, so the draft's flow runs that step again. Use it to try a deployment change on real work beside the live version. To compare the try's runs with the past ones, use boxxy_try_get. A new item's text goes in body, and fields with a body key, or a key the item type's schema would drop, are refused. A copy refuses a past item whose stored fields hold a body key, a key the draft's flow doesn't ask for after the copied history, and a key whose run continues another run's session. A try item never becomes real work.",
    destructive: false,
    idempotent: false,
  },
  'try.get': {
    description:
      "Returns a try: how it was filed, whether its item is live and its verdict, each run it settled with its input, outcome, usage and minutes, and, for each key the copied past item settled too, the past run's input, outcome, usage and minutes and the paths where the two values differ. Use it to judge a try of a deployment change against the past run. To file a try, use boxxy_try_file. It reads the record, and evaluates nothing.",
  },
  'item.file': {
    description:
      "Files an item of an item type with a title and fields, and returns the item's key and whether this call filed it. Use it to give boxxy new work, with a stable key of your own, such as idea/login-loop, so a repeat of the call files nothing. To find the item types and the fields each one takes, use boxxy_item_types. To change an item already filed, use boxxy_item_edit. Put the item's text in body, never in fields. It refuses fields that the item type's schema refuses or would drop, naming each dropped key, and fields with a body key, and an item type the live version lacks.",
    destructive: false,
    idempotent: true,
  },
  'item.send': {
    description:
      "Sends a message, such as a go-ahead, to an item's flow, and returns the record sequence of the received message. Use it to answer a report that asks for a reply, or to tell a flow something it receives. boxxy_item_why lists each message the item awaits, with the schema of its value and the item's newest report before the wait began. To change the item's own title or fields, use boxxy_item_edit. It refuses a message name the item's flow doesn't receive, a value its schema refuses, and an item that has ended.",
    destructive: false,
    idempotent: false,
  },
  'item.get': {
    description:
      "Returns one item by its key, with its item type, title, body, fields and whether it is live. Pass result to add what an ended item ended with, its reason and its value, which is null for a live item. The result is opt-in because it can be large, so ask for it only when you need it. Use it when you know the item's key. To find items by item type, or by whether they are live, use boxxy_item_list. To see why an item is where it is, use boxxy_item_why.",
  },
  'item.list': {
    description:
      "Lists items, each with its key, item type, title and whether it is live. Use it to find an item's key. To read one item with its body and fields, use boxxy_item_get. It never returns bodies or fields.",
  },
  'item.edit': {
    description:
      "Changes a live item's title, body or fields, and returns the item's key with what changed. Use it to correct or add to an item after it is filed. To send a flow a message, use boxxy_item_send. The fields you pass replace the old fields whole. Put the item's text in body, never in fields. It refuses fields the item type's schema refuses or would drop, fields with a body key, and an item that has ended.",
    destructive: true,
    idempotent: true,
  },
  'item.close': {
    description:
      "Closes a live item with a one-sentence reason, and returns the item's key. Use it when the work is no longer wanted. To stop one run and keep the item, use boxxy_run_cancel. It refuses an item that has ended.",
    destructive: true,
    idempotent: true,
  },
  'item.why': {
    description:
      "Says why an item is where it is: the version and flow that evaluated it, the fact that caused that evaluation, the keys it read, its verdict, the faults it found, each message it waits on with the JSON Schema of the value boxxy_item_send takes and the item's newest report before the wait began, and each wanted run with its state, its pool, the runs ahead of it, each full limit it counts in and when its pool's pause ends. Use it when an item seems stuck or a run has not started, and to read the question a flow asks before you answer it with boxxy_item_send. To get the item's whole history, use boxxy_history_pull. It reads what boxxy stored when it decided, and evaluates nothing.",
  },
  'item.types': {
    description:
      "Lists the live version's item types, each with the flow it runs and the JSON Schema of the fields boxxy_item_file takes for it, and returns the live version's hash. Use it before you file an item, to pick its item type and shape its fields. To read one filed item's fields, use boxxy_item_get. The flow is null for an item type whose route picks a flow for each item, and that flow can refuse fields that the listed schema takes. It reads the live version only, never a draft's.",
  },

  // null: the call streams until the caller ends it, and an MCP tool call must end
  'item.watch': null,
  'run.retry': {
    description:
      "Reopens the run key an item is held on with a fresh budget of attempts, and returns the item and the key. Use it after you fix what held the item, such as a key whose attempts all failed or a key the flow named when it held. To find the key, use boxxy_item_why. It refuses a key the item isn't held on, and an item that has ended.",
    destructive: false,
    idempotent: false,
  },
  'run.cancel': {
    description:
      "Cancels an item's run under a key, and returns the item and the key. Use it to stop a run you no longer want. To end the whole item, use boxxy_item_close, and to find an item's run keys, use boxxy_item_why. It refuses an item that has ended.",
    destructive: true,
    idempotent: true,
  },
  'versions.put': {
    description:
      "Builds and checks a deployment commit's files, stores them as a version, and returns the version's hash and its manifest of item types, limits and pools. Use it to load a deployment commit as a version. To try a change without loading it, put a draft with boxxy_draft_put. It refuses files that fail the build or the check, and then stores nothing.",
    destructive: true,
    idempotent: true,
  },

  // null: the owner manages the public door over `/rpc` only, so no procedure gets an MCP tool
  'auth.passkey.enroll': null,
  'auth.client.add': null,
  'auth.client.list': null,
  'auth.client.remove': null,
  'auth.grant.list': null,
  'auth.grant.remove': null,
} as const satisfies {
  readonly [Name in ProcedureName]: ToolEntry<(typeof procedures)[Name]['effect']> | null;
};
