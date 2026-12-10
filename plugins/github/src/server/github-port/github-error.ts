// A call that GitHub answered with a status the port can't read as an outcome, or a body of an
// unknown shape. The message holds the method, the path and the status, never a header or a key.
export class GithubError extends Error {
  readonly status: number | null;

  constructor(message: string, status: number | null) {
    super(message);

    this.name = 'GithubError';
    this.status = status;
  }
}
