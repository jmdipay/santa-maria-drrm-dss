import { build } from 'esbuild';
import { cp, mkdir, readdir, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = path.join(root, 'web');
const destination = path.join(root, 'public');
async function assertDeploymentInput() {
  if (!process.env.VERCEL) return;
  try {
    if ((await readdir(path.join(destination, 'data'))).length) {
      throw new Error('Deployment refused: legacy public/data snapshots are present. Exclude public/data via .gitignore and .vercelignore; never upload old operational snapshots.');
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}
await assertDeploymentInput();
await access(path.join(source, 'index.html'));
await access(path.join(source, 'app.js'));
await mkdir(destination, { recursive: true });
for (const entry of await readdir(source, { withFileTypes: true })) {
  if (entry.name === 'app.js') continue;
  await cp(path.join(source, entry.name), path.join(destination, entry.name), { recursive: entry.isDirectory() });
}
await mkdir(path.join(destination, 'assets'), { recursive: true });
try {
  await cp(path.join(root, 'assets', 'images'), path.join(destination, 'assets', 'images'), { recursive: true });
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
await build({
  entryPoints: [path.join(source, 'app.js')],
  outfile: path.join(destination, 'app.js'),
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: ['es2022'],
  minify: true,
  sourcemap: false,
  legalComments: 'eof',
  logLevel: 'info',
});
await assertDeploymentInput();
console.log('Built public/index.html and browser assets. Existing public/data snapshots preserved.');
