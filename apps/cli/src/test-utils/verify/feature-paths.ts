// Globs are root-relative, as `git ls-files` prints them, and match with Bun.Glob. Name every
// package by hand, in the core paths, a feature's own paths or the ignore list, never with a glob
// over every package, so a new package stays unmapped until you place it.

// The code under every journey: shared libs, the core modules and adapters, the CLI's and the
// server's wiring, and the harness. A change here runs only the smoke journeys. When you can't tell
// which feature a path belongs to, leave it here.
const corePaths = [
  // shared code that every package imports
  'libs/{content-hash,contract,model,prompt-template}/**',

  // filing an item ends the attempts of the item it replaces; the example rules and their prompts,
  // which the harness loads at every `up`; the concepts the server checks the rules against; the
  // phase kinds, and the merge rule they load
  'modules/{closeout,dispatch,planning,rules,train}/**',

  // the store under every journey, and the public door that every `up` serves and `doctor` signs
  // in through
  'adapters/{auth-oauth,store-sqlite}/**',

  // `doctor` reads a stage time from the real pepys that every `up` starts
  'packages/pepys/src/{boxxy-source,boxxy-work-plugin,build-boxxy-plugin,create-pepys-reader,index,types,wire-fact-schemas}.ts',
  'packages/pepys/src/{consumers,generated,queries,test-utils,work}/**',

  // the harness, which shapes the app that each journey drives
  'apps/cli/src/test-utils/verify/harness/**',

  // the CLI's entry points, its argument parser and the helpers that its tests share
  'apps/cli/src/*',
  'apps/cli/src/{cli,test-utils}/*',

  // the hook plugin, which no journey loads
  'apps/cli/hook-plugin/**',

  // every journey files and reads items, and no journey runs the relation, auth or transcript
  // commands
  'apps/cli/src/commands/{all-commands,auth-commands,item-commands,parse-criterion-flag,read-findings,read-item-body,relation-commands,to-listed-items,to-shown-item,transcript-commands}.ts',

  // the server's entry points, the access check on every call, the rules loader, the outbox, and
  // the test server that the harness runs
  'apps/server/src/*',
  'apps/server/src/{auth,outbox,rules,test-utils}/**',

  // the transcript archive, which the test server builds at every `up` and each tick's cleanup
  // writes to
  'apps/server/src/transcripts/create-transcript-archive.ts',

  // the item handlers and what they import, the runner status that `doctor` reads, and the
  // handlers that no journey calls
  'apps/server/src/handlers/{api,auth-handlers,build-acceptance,build-attempt-record,build-item-detail,build-item-record,build-item-row,build-owner-fact,build-runner-fact,build-transcript-summary,collect-item-page,format-instant,format-position,format-refusal,item-handlers,outbox-handlers,pick-call-ids,read-item-ids,read-last-lever-seq,relation-handlers,resolve-item-id,rules-handlers,runner-handlers,signoff-item-handler,to-wire-json,write-levers}.ts',
] as const;

// The verify CLI's registry, its path map, its targets and the files that run them. They drive and
// read the app and never shape it, so the first smoke journey, which runs the CLI end to end,
// checks a change to them. The harness shapes the app, and stays core.
const verifyToolPaths = [
  'apps/cli/src/test-utils/verify/{build-mcp-servers,collect-read-tools,collect-unmapped-paths,constants,create-local-mcp-client,define-verify,expect-equal,feature-paths,pick-hold-state,post-control,run-boxxy,verify,verify-context,verify-registry}.ts',
  'apps/cli/src/test-utils/verify/doctor/{check-mcp-door,check-mcp-sign-in,parse-door-metadata}.ts',
] as const;

// the tick that claims, settles, watches and merges, and the verifier that the test server builds:
// the tick's merge job reads the verify gate through it, and so does a session's verdict evidence
const tick = [
  'apps/server/src/tick/run-tick.ts',
  'adapters/verifier-wringer/src/{create-wringer-verifier,index,types}.ts',
] as const;

// a session's start hook, its close-out and its reads, as the harness runs them
const session = [
  ...tick,
  'apps/cli/src/commands/{attempt-commands,describe-checked-refusal,describe-close-out-problem,hook-commands}.ts',
  'apps/cli/src/hooks/{build-skill-exclude,format-session-guide,install-skills,parse-hook-payload,pick-pull-request-url,run-post-tool-use-hook,run-session-start-hook,wait-for-attempt}.ts',
  'adapters/git-subprocess/src/{build-git-env,create-git-runner,index,types}.ts',
  'apps/server/src/handlers/{attempt-handlers,attempt-transcript-handler,read-session-attempt}.ts',
  'apps/server/src/transcripts/make-attempt-row-filter.ts',
] as const;

// The globs each feature owns, before the smoke journeys take the core paths and every other
// feature's globs too. Name a feature's files one by one, so a new file stays unmapped. A CLI
// command that every `up` loads maps to its own journey, so a load failure fails that journey.
const ownPaths = {
  'file-item': verifyToolPaths,

  // the journey that records a check and a verdict against the harness's forge
  'claim-settle': [...session, 'apps/cli/src/test-utils/verify/checked-evidence-journey.ts'],
  'report-cost': [
    ...session,
    'apps/cli/src/commands/report-commands.ts',
    'apps/server/src/handlers/report-handlers.ts',

    // the sink that sends facts to pepys, which only this journey drains
    'packages/pepys/src/create-pepys-fact-sink.ts',
    'packages/pepys/src/sink/{is-outgoing-fact,pick-sink-answer,to-wire-fact}.ts',
  ],
  'plan-ordering': [
    ...session,
    'apps/cli/src/commands/plan-commands.ts',
    'apps/server/src/handlers/plan-handlers.ts',
  ],
  'runner-pause': [...tick, 'apps/cli/src/commands/runner-commands.ts'],
  'hold-notice': [
    ...session,
    'apps/cli/src/commands/notices-commands.ts',
    'apps/server/src/handlers/notices-handlers.ts',
  ],
  'hold-recovery': session,
  'owner-signoff': [
    ...session,
    'apps/cli/src/commands/signoff-commands.ts',
    'apps/server/src/handlers/signoff-handlers.ts',

    // the journey that holds an item at the sign-off, and the steps it calls
    'apps/cli/src/test-utils/verify/signoff-journey.ts',
  ],

  // the public door and its OAuth server, which sit in the core paths too
  'owner-mcp': ['adapters/auth-oauth/**', 'apps/server/src/auth/**'],
} as const satisfies Record<string, readonly string[]>;

export type FeatureName = keyof typeof ownPaths;

// The journeys that run for a change to the core paths or to any feature's files: together they
// show that the app starts, files items, and claims, closes out and settles one. The first one
// also checks the verify tool.
export const smokeFeatures = [
  'file-item',
  'claim-settle',
] as const satisfies readonly FeatureName[];

const [firstSmokeFeature] = smokeFeatures;

// The first smoke journey alone checks the verify tool, so the other smoke journeys leave its paths
// out.
const everyOwnPath = [
  ...new Set(
    Object.entries(ownPaths)
      .filter(([name]) => name !== firstSmokeFeature)
      .flatMap(([, paths]) => paths),
  ),
];

export const featurePaths = {
  'file-item': buildFeatureGlobs('file-item'),
  'claim-settle': buildFeatureGlobs('claim-settle'),
  'report-cost': buildFeatureGlobs('report-cost'),
  'plan-ordering': buildFeatureGlobs('plan-ordering'),
  'runner-pause': buildFeatureGlobs('runner-pause'),
  'hold-notice': buildFeatureGlobs('hold-notice'),
  'hold-recovery': buildFeatureGlobs('hold-recovery'),
  'owner-signoff': buildFeatureGlobs('owner-signoff'),
  'owner-mcp': buildFeatureGlobs('owner-mcp'),
} as const satisfies Record<FeatureName, readonly string[]>;

// A path that one of these globs matches counts as no change, even where a feature's globs match
// it too.
export const ignoredPaths = [
  // 1. No runtime effect: prose, tests and benches. Never `**/*.md`: the rules' prompts are
  //    markdown that the server sends to each session.
  'docs/**',
  '**/README.md',
  '**/CHANGELOG.md',
  'AGENTS.md',
  'CLAUDE.md',
  '**/LICENSE',
  '**/*.test.ts',
  '**/bench/**',

  // 2. Build, lint, CI and editor wiring, which Bun never reads when it runs the source.
  '**/tsconfig*.json',
  '**/turbo.json',
  'bunfig.toml',
  'rig.config.ts',
  'knip.json',
  '.oxlintrc.json',
  'oxfmt.config.ts',
  '.formatignore',
  '.editorconfig',
  '.gitattributes',
  '.gitignore',
  '.gitleaks.toml',
  'commitlint.config.js',

  // the hook config
  '{lefthook.yml,.lefthook/**}',
  'audit-ignores.json',
  'socket.yml',
  'review.json',
  'renovate.json',

  // the skills, the verify skill's feature map among them
  '.agents/**',
  '.claude/**',
  '.codex/**',
  '.github/**',
  'scripts/**',

  // 3. The files that Renovate and release-please change. A dependency bump merges on green CI
  //    with no verdict. Each manifest is named, never `**/package.json`, so a new package's
  //    manifest stays unmapped until you place it.
  'package.json',
  'apps/{cli,server}/package.json',
  'modules/{closeout,dispatch,planning,rules,train}/package.json',
  'adapters/{auth-oauth,caller-proof-imp,forge-github,notifier-atc,review-noslop,store-sqlite,verifier-wringer,worker-atc}/package.json',
  'libs/{content-hash,contract,model,prompt-template}/package.json',
  'packages/pepys/package.json',
  'bun.lock',
  '.bun-version',
  '.release-please-manifest.json',
  'release-please-config.json',

  // 4. Code that no journey runs: the harness runs fakes in place of most adapters, and composes
  //    the server itself, so the server's own start, config, timers and rules loader never run.
  //    Their own tests, the server's start tests on the atc stand-in and the live proof cover them.
  'adapters/worker-atc/**',
  'adapters/caller-proof-imp/**',
  'adapters/notifier-atc/**',
  'adapters/git-subprocess/src/create-git-reader.ts',
  'adapters/forge-github/**',
  'adapters/review-noslop/**',
  'apps/server/src/{main,start-server,no-caller-proof,create-capacity-backoff}.ts',
  'apps/server/src/config/**',
  'apps/server/src/rules/{create-rules-holder,read-rules-checkout}.ts',
  'apps/server/src/tick/start-tick-loop.ts',
  'apps/server/src/outbox/start-outbox-sender.ts',

  // 5. Test doubles that only tests load: the verifier's report builders.
  'adapters/verifier-wringer/src/test-utils/**',
] as const;

function buildFeatureGlobs(name: FeatureName): string[] {
  const isSmoke = smokeFeatures.some((smokeName) => smokeName === name);
  const smokePaths = isSmoke ? [...corePaths, ...everyOwnPath] : [];

  return [...new Set([...ownPaths[name], ...smokePaths])];
}

const workspaceFolders = ['apps', 'modules', 'adapters', 'libs', 'packages'] as const;

// Names each workspace package, as `<folder>/<name>`, that no list places. Only a glob whose package
// part spells out the package's name, such as `libs/{model,contract}/**`, and that matches one of
// the package's files places it: `**/package.json` and `libs/**` never do.
export function getUnplacedPackages(
  trackedFiles: readonly string[],
  placedGlobs: readonly string[] = [
    ...corePaths,
    ...Object.values(ownPaths).flat(),
    ...ignoredPaths,
  ],
): string[] {
  const packages = new Set(
    trackedFiles.flatMap((path) => {
      const [folder, name, ...rest] = path.split('/');

      // a file directly under a workspace folder belongs to no package
      return workspaceFolders.some((root) => root === folder) &&
        name !== undefined &&
        rest.length > 0
        ? [`${folder}/${name}`]
        : [];
    }),
  );

  return [...packages].filter((workspacePackage) => {
    const [folder, name] = workspacePackage.split('/');
    const prefix = `${workspacePackage}/`;

    const globs = placedGlobs
      .filter((glob) => {
        const [globFolder, packagePart] = glob.split('/');

        const spelledOut =
          packagePart !== undefined && packagePart.startsWith('{') && packagePart.endsWith('}')
            ? packagePart.slice(1, -1).split(',')
            : [packagePart];

        return globFolder === folder && spelledOut.includes(name);
      })
      .map((glob) => new Bun.Glob(glob));

    return !trackedFiles.some(
      (path) => path.startsWith(prefix) && globs.some((glob) => glob.match(path)),
    );
  });
}
