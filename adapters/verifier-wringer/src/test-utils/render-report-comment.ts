import type { ReportComment } from '../report-comment-schema.ts';

const commentOpen = '<!-- wringer-data v2 ';

// The data comment as `bun verify publish` of a wringer with a gate writes it. JSON Unicode escapes
// keep `<`, `>`, a backtick and `--` out of the text, so the comment cannot end early.
export function renderReportComment(comment: ReportComment): string {
  const json = JSON.stringify(comment)
    .replaceAll('<', String.raw`\u003c`)
    .replaceAll('>', String.raw`\u003e`)
    .replaceAll('`', String.raw`\u0060`)
    .replaceAll(/-(?=-)/gu, String.raw`\u002d`);

  return `${commentOpen}${json} -->`;
}
