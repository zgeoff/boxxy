// A branch name as URL path segments: each `/` stays a separator, and every other reserved
// character, such as `#`, is escaped.
export function toBranchPath(branch: string): string {
  return branch
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}
