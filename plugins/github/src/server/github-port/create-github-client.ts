import type { z } from 'zod';
import { apiVersion, githubAPIURL, githubLimits } from './constants.ts';
import { GithubError } from './github-error.ts';

type Method = 'POST' | 'PUT' | 'PATCH' | 'DELETE';

interface GithubAnswer {
  readonly status: number;

  // null for a body that is not JSON
  readonly body: unknown;
}

export interface GithubClient {
  // null for a 404
  readJson: <Schema extends z.ZodType>(
    path: string,
    schema: Schema,
  ) => Promise<z.output<Schema> | null>;

  // pages until a short page, up to `maxPages`; a 404 in the middle of a list is an error
  readPages: <Item>(path: string, maxPages: number, schema: z.ZodType<Item[]>) => Promise<Item[]>;

  // one call with a JSON body; the caller reads every status
  writeJson: (method: Method, path: string, body?: object) => Promise<GithubAnswer>;
}

export interface GithubClientOptions {
  readonly fetch: typeof globalThis.fetch;

  // the bearer token: the App's JWT, or an installation's token
  readonly token: string;
}

// Calls on GitHub's REST API. A read that fails for any reason but a 404 throws.
export function createGithubClient(options: GithubClientOptions): GithubClient {
  const headers: Record<string, string> = {
    accept: 'application/vnd.github+json',
    authorization: `Bearer ${options.token}`,
    'x-github-api-version': apiVersion,
    'user-agent': 'boxxy-github',
  };

  const readJson = async <Schema extends z.ZodType>(
    path: string,
    schema: Schema,
  ): Promise<z.output<Schema> | null> => {
    const response = await options.fetch(`${githubAPIURL}${path}`, { method: 'GET', headers });

    if (response.status === 404) {
      return null;
    }

    if (!response.ok) {
      throw new GithubError(`GitHub answered ${response.status} to GET ${path}`, response.status);
    }

    const body: unknown = await response.json();

    const parsed = schema.safeParse(body);

    if (!parsed.success) {
      throw new GithubError(`GitHub gave an unknown body to GET ${path}`, response.status);
    }

    return parsed.data;
  };

  const readPages = async <Item>(
    path: string,
    maxPages: number,
    schema: z.ZodType<Item[]>,
  ): Promise<Item[]> => {
    const items: Item[] = [];
    const separator = path.includes('?') ? '&' : '?';

    for (let page = 1; page <= maxPages; page += 1) {
      const rows = await readJson(
        `${path}${separator}per_page=${githubLimits.pageSize}&page=${page}`,
        schema,
      );

      if (rows === null) {
        throw new GithubError(`GitHub did not find GET ${path}`, 404);
      }

      items.push(...rows);

      if (rows.length < githubLimits.pageSize) {
        break;
      }
    }

    return items;
  };

  const writeJson = async (method: Method, path: string, body?: object): Promise<GithubAnswer> => {
    const response = await options.fetch(`${githubAPIURL}${path}`, {
      method,
      headers: { ...headers, 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

    const text = await response.text();

    return { status: response.status, body: parseJsonText(text) };
  };

  return { readJson, readPages, writeJson };
}

function parseJsonText(text: string): unknown {
  try {
    const parsed: unknown = JSON.parse(text);

    return parsed;
  } catch {
    return null;
  }
}
