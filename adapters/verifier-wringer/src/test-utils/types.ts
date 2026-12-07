import type { ReportComment } from '../report-comment-schema.ts';

type MockFeatureStatus = 'verified' | 'stale' | 'missing' | 'unchanged' | 'unpinned';

export interface MockWringerReportInput {
  readonly features: readonly { readonly name: string; readonly status: MockFeatureStatus }[];
}

type MockVerdict = Omit<ReportComment['claims'][number], 'evidenceDigest' | 'evidenceCount'>;

export interface MockWringerReport {
  readonly base: string;
  readonly fingerprint: string;
  readonly complete: boolean;
  readonly features: readonly {
    readonly name: string;
    readonly changed: boolean;
    readonly status: MockFeatureStatus;
    readonly verdict: MockVerdict | null;
  }[];
}
