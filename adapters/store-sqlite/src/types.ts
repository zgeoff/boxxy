// The tables as Kysely reads and writes them, written from the migrations by
// `bun run generate`. Times are ms since the epoch, and each json column holds JSON text.
export interface StoreTables {
  readonly item_evaluations: {
    readonly item: string;
    readonly changes: number;
    readonly evaluated_changes: number;
    readonly version: string | null;
    readonly flow: string | null;
    readonly trigger: number | null;
    readonly verdict: string | null;
    readonly reads: string | null;
    readonly awaits: string | null;
    readonly filings: string | null;
    readonly faults: string | null;
    readonly cause: number | null;
    readonly cause_pending: number;
    readonly awaits_through: string | null;
    readonly awaits_since: string | null;
  };
  readonly wanted_runs: {
    readonly item: string;
    readonly key: string;
    readonly step: string;
    readonly recipe: string;
    readonly input: string;
    readonly continues: string | null;
    readonly fields: string;
    readonly item_type: string;
    readonly try: number;
    readonly ran_with: string;
    readonly attempt: number;
    readonly wanted_at: number;
    readonly pool: string | null;
    readonly sort_key: string | null;
  };
  readonly attempts: {
    readonly attempt_id: string;
    readonly item: string;
    readonly item_type: string;
    readonly flow: string;
    readonly try: number;
    readonly key: string;
    readonly step: string;
    readonly attempt: number;
    readonly recipe: string;
    readonly version: string;
    readonly pool: string;
    readonly continues: string | null;
    readonly state: string;
    readonly session: string | null;
    readonly recorded: string | null;
    readonly input: string;
    readonly usage: string | null;
    readonly touched: string | null;
    readonly return_reason: string | null;
    readonly wanted_at: number;
    readonly claimed_at: number;
    readonly history_at_claim: number;
    readonly started_at: number | null;
    readonly last_activity_at: number | null;
    readonly history_at_return: number | null;
    readonly worker: string | null;
    readonly function: string | null;
    readonly forgotten_at: number | null;
    readonly forget_failure: string | null;
    readonly forget_failed_at: number | null;
    readonly continued: string | null;
    readonly continued_recorded: number;
  };
  readonly seats: {
    readonly limit: string;
    readonly attempt_id: string;
  };
  readonly history: {
    readonly item: string;
    readonly sequence: number;
    readonly kind: string;
    readonly key: string | null;
    readonly step: string | null;
    readonly attempt_id: string | null;
    readonly settled: string | null;
    readonly value: string | null;
    readonly name: string | null;
    readonly sender: string | null;
    readonly reason: string | null;
    readonly copied: number;
  };
  readonly pool_backoffs: {
    readonly pool: string;
    readonly returns: number;
    readonly until: number;
  };
  readonly outbox: {
    readonly sequence: number | null;
    readonly fact: string;
  };
  readonly outbox_cursors: {
    readonly kind: string;
    readonly name: string;
    readonly sequence: number;
    readonly retry_through: number | null;
  };
  readonly items: {
    readonly key: string;
    readonly type: string;
    readonly title: string;
    readonly body: string | null;
    readonly fields: string;
    readonly version: string;
    readonly flow: string;
    readonly filed_by: string;
    readonly try: string | null;
    readonly filed_at: number;
    readonly state: string;
    readonly end_reason: string | null;
    readonly end_value: string | null;
    readonly copy: string | null;
  };
  readonly versions: {
    readonly hash: string;
    readonly bundle: Uint8Array;
    readonly files: string;
    readonly live: number;
  };
}
