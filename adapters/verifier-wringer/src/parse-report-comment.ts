import { reportCommentSchema } from './report-comment-schema.ts';
import type { ReportComment } from './report-comment-schema.ts';

const commentOpen = '<!-- wringer-data v2 ';
const commentClose = ' -->';
const versionOneOpen = '<!-- wringer-report v1';

type CommentRead =
  | { readonly ok: true; readonly comment: ReportComment }
  | {
      readonly ok: false;
      readonly reason: 'none' | 'version-1' | 'newer-version' | 'several' | 'unclosed' | 'invalid';
      readonly message: string;
    };

// Reads the one version 2 data comment of a pull request body.
export function parseReportComment(body: string): CommentRead {
  const found = [...body.matchAll(/<!-- wringer-data v(?<version>\d+)/gu)].map((match) => ({
    version: Number(match.groups?.['version']),
    start: match.index,
  }));

  if (found.some((item) => item.version > 2)) {
    return {
      ok: false,
      reason: 'newer-version',
      message: 'The PR body holds a data comment from a newer wringer.',
    };
  }

  const current = found.filter((item) => item.version === 2);

  if (found.length > current.length) {
    return invalid('The PR body holds a data comment of an unknown version.');
  }

  if (current.length > 1) {
    return {
      ok: false,
      reason: 'several',
      message: 'The PR body holds more than one wringer data comment.',
    };
  }

  const [only] = current;

  if (only === undefined) {
    return body.includes(versionOneOpen)
      ? { ok: false, reason: 'version-1', message: 'The PR body holds a version 1 report.' }
      : { ok: false, reason: 'none', message: 'The PR body holds no wringer data comment.' };
  }

  if (!body.startsWith(commentOpen, only.start)) {
    return invalid('The wringer data comment does not open with its version and a space.');
  }

  const textStart = only.start + commentOpen.length;
  const end = body.indexOf(commentClose, textStart);

  if (end === -1) {
    return {
      ok: false,
      reason: 'unclosed',
      message: 'The wringer data comment in the PR body is not closed.',
    };
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(body.slice(textStart, end));
  } catch {
    return invalid('The wringer data comment does not hold valid JSON.');
  }

  const comment = reportCommentSchema.safeParse(parsed);

  return comment.success
    ? { ok: true, comment: comment.data }
    : invalid(`The wringer data comment does not match the schema: ${comment.error.message}`);
}

function invalid(message: string): CommentRead {
  return { ok: false, reason: 'invalid', message };
}
