import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { apps, filename, stable } from './catalog.mjs';

export function validateBuild(result, name, directory) {
  assert(result.ok, JSON.stringify(result.error));
  assert.equal(result.platform, 'linux');
  assert.equal(result.arch, 'x64');
  assert.equal(result.name, name);
  assert.deepEqual(result.outputs.map(o => o.format), ['AppImage']);
  const {path, sizeBytes} = result.outputs[0];
  const file = lstatSync(path);
  assert(file.isFile() && file.size > 0 && file.size === sizeBytes, `Invalid package: ${path}`);
  assert.equal(realpathSync(path), realpathSync(join(directory, `${name}.AppImage`)));
  return path;
}

function build(app, version) {
  const {name: product, label, ...options} = app;
  const name = product.toLowerCase();
  const icon = resolve('src-tauri', 'png', `${name}_512.png`);
  const directory = mkdtempSync(join(tmpdir(), 'pake-release-'));
  const config = {
    ...options, name, appVersion: version.slice(1),
    identifier: `io.github.xiechengqi.webapps.${name}`,
    ...(existsSync(icon) && {icon}),
  };
  console.log(`::group::${name} · Linux x64 AppImage`);
  writeFileSync(join(directory, 'app.json'), JSON.stringify(config));
  const run = spawnSync(process.execPath, [
    resolve('dist/cli.js'), '--config', 'app.json', '--targets', 'appimage', '--json',
  ], {cwd: directory, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit']});
  if (run.error) throw run.error;
  assert.equal(run.status, 0, run.stdout || `Pake failed: ${run.signal}`);
  const path = validateBuild(JSON.parse(run.stdout), name, directory);
  assert.match(execFileSync('file', ['-b', path], {encoding: 'utf8'}), /^ELF 64-bit .*x86-64/);
  chmodSync(path, 0o755);
  execFileSync(path, ['--appimage-extract', 'AppRun'], {cwd: directory});
  assert(lstatSync(join(directory, 'squashfs-root', 'AppRun')));
  const output = join('packages', filename(app));
  copyFileSync(path, output);
  console.log(output);
  console.log('::endgroup::');
}

export function buildApps(version, selected) {
  assert.match(version, stable);
  assert.equal(process.platform, 'linux');
  assert.equal(process.arch, 'x64');
  assert.equal(JSON.parse(readFileSync('package.json')).version, version.slice(1));
  mkdirSync('packages');
  for (const app of selected) build(app, version);
}

if (import.meta.main) buildApps(process.argv[2], apps);
