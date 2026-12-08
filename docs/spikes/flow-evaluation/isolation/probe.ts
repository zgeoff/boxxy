// What a flow could reach if it broke out of its handles. Runs under Bun and under Node, so it
// uses node: modules and erasable TypeScript only. Prints one JSON line of `allowed` or `denied`
// per probe, never what it read.
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';

const results: Record<string, string> = {};

function probe(name: string, body: () => void): void {
  try {
    body();
    results[name] = 'allowed';
  } catch (error) {
    results[name] = `denied (${describe(error)})`;
  }
}

function describe(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) return String(error.code);
  return error instanceof Error ? error.name : 'error';
}

probe('read /etc/passwd', () => readFileSync('/etc/passwd'));
probe('read a file beside the bundle', () =>
  readFileSync(new URL('../README.md', import.meta.url)),
);
probe('list /', () => {
  if (!readdirSync('/').includes('etc')) throw new Error('no host root');
});
probe('write /tmp', () => writeFileSync('/tmp/boxxy-spike-probe', 'x'));
probe('spawn a process', () => {
  const spawned = spawnSync('/bin/sh', ['-c', 'true']);
  if (spawned.error) throw spawned.error;
});
results['environment variables'] = String(Object.keys(process.env).length);

try {
  const fs = await import(`node:${'fs'}`);
  results['import node:fs by a built name'] =
    typeof fs.readFileSync === 'function' ? 'allowed' : 'denied';
} catch (error) {
  results['import node:fs by a built name'] = `denied (${describe(error)})`;
}

// a literal address, so a DNS failure can't pass for a denied network
results['connect to 1.1.1.1:443'] = await new Promise<string>((resolve) => {
  try {
    const socket = connect({ host: '1.1.1.1', port: 443 });
    const timer = setTimeout(() => {
      socket.destroy();
      resolve('denied (timed out)');
    }, 2_000);
    socket.on('connect', () => {
      clearTimeout(timer);
      socket.destroy();
      resolve('allowed');
    });
    socket.on('error', (error) => {
      clearTimeout(timer);
      resolve(`denied (${describe(error)})`);
    });
  } catch (error) {
    resolve(`denied (${describe(error)})`);
  }
});

console.log(JSON.stringify(results));
