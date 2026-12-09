import { renderReportComment } from './render-report-comment.ts';
import type { MockWringerReport } from './types.ts';

// The data comment that `bun verify publish` writes into a pull request body for the report: one
// claim per verdict, each with the digest of an empty evidence list.
export function buildMockWringerComment(report: MockWringerReport): string {
  const evidenceDigest = new Bun.CryptoHasher('sha256').update('[]').digest('hex');

  return renderReportComment({
    version: 2,
    registry: 'boxxy-verify',
    base: report.base,
    fingerprint: report.fingerprint,
    claims: report.features.flatMap((feature) =>
      feature.verdict === null ? [] : [{ ...feature.verdict, evidenceDigest, evidenceCount: 0 }],
    ),
  });
}
