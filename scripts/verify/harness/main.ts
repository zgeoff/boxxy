import { startExampleServer } from './start-example-server.ts';

// The process that `bun verify up` launches: the local server with the example deployment live, and
// one ready line once it answers. A failure before that exits 1 with the cause on stderr.
const folder = process.env['BOXXY_VERIFY_DIR'];

if (folder === undefined) {
  console.error('set BOXXY_VERIFY_DIR; `bun verify up` sets it');
  process.exit(1);
}

try {
  const server = await startExampleServer(folder);

  console.log(
    JSON.stringify({ event: 'listening', boxxy: server.url, mcp: server.mcpURL, folder }),
  );

  const stopped = Promise.withResolvers<null>();

  process.once('SIGTERM', () => {
    stopped.resolve(null);
  });

  await stopped.promise;

  await server.stop();

  process.exit(0);
} catch (error) {
  const cause = Error.isError(error) ? (error.stack ?? error.message) : String(error);

  console.error(cause);
  process.exit(1);
}
