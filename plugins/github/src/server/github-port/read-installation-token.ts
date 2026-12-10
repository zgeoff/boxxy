import { createGithubClient } from './create-github-client.ts';
import { GithubError } from './github-error.ts';
import { githubSchemas } from './github-schemas.ts';

// Looks up the App's installation on the repo with the App's JWT, and mints that installation's
// token. Null when the App is not installed on the repo. The error names the status only, because
// the request carries the JWT.
export async function readInstallationToken(
  fetch: typeof globalThis.fetch,
  jwt: string,
  repo: string,
): Promise<string | null> {
  const app = createGithubClient({ fetch, token: jwt });

  const installation = await app.readJson(
    `/repos/${repo}/installation`,
    githubSchemas.installation,
  );

  if (installation === null) {
    return null;
  }

  const path = `/app/installations/${installation.id}/access_tokens`;

  const answer = await app.writeJson('POST', path);

  const minted = githubSchemas.installationToken.safeParse(answer.body);

  if (answer.status !== 201 || !minted.success) {
    throw new GithubError(`GitHub answered ${answer.status} to POST ${path}`, answer.status);
  }

  return minted.data.token;
}
