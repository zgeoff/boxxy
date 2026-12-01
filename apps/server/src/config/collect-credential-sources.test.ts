import { expect, test } from 'bun:test';
import { collectCredentialSources } from './collect-credential-sources.ts';

test('it keeps only the git sources that name a credential', () => {
  const withCredential = {
    url: 'https://git.example.test/example/app.git',
    ref: 'main',
    credentialRef: { name: 'EXAMPLE_GIT_TOKEN' },
  };

  const sources = collectCredentialSources({
    'example/app': withCredential,
    'example/open': { url: 'https://git.example.test/example/open.git', ref: 'main' },
    'example/local': '/tmp/boxxy-test/local',
  });

  expect(sources).toStrictEqual([withCredential]);
});
