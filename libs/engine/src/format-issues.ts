interface Issue {
  readonly path: readonly PropertyKey[];
  readonly message: string;
}

// one line per schema issue, as `fields.repo: Required`
export function formatIssues(root: string, issues: readonly Issue[]): string[] {
  return issues.map((issue) => `${[root, ...issue.path.map(String)].join('.')}: ${issue.message}`);
}
