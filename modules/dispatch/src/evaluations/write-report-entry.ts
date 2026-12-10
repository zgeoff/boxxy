import type { StoreTransaction } from '../types.ts';

export interface ReportEntryWrite {
  readonly item: string;
  readonly key: string;

  // the report's name in the flow
  readonly report: string;

  // as the report's schema parsed it
  readonly value: unknown;

  // the reporter the flow binds the report to, in the version the item runs on
  readonly reporter: string;

  // the hash of the version the item runs on
  readonly version: string;

  // true for an item on a draft
  readonly try: boolean;

  // ms since the epoch
  readonly now: number;
}

// The one write of `report.sent`: the fact, which the sender delivers to the reporter, and the
// `report` entry, so the flow sends nothing under the key again.
export async function writeReportEntry(
  transaction: StoreTransaction,
  write: ReportEntryWrite,
): Promise<void> {
  await transaction.writeFact({
    fact: {
      type: 'report.sent',
      item: write.item,
      version: write.version,
      try: write.try,
      key: write.key,
      report: write.report,
      value: write.value ?? null,
      reporter: write.reporter,
    },
    at: write.now,
  });

  await transaction.writeHistoryEntry({
    kind: 'report',
    item: write.item,
    key: write.key,
    report: write.report,
  });
}
