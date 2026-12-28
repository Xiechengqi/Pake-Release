import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { apps, filename, platforms, stable } from './catalog.mjs';

export function validateBuild(result, platform, name, directory) {
  const target = platforms[platform];
  assert(result.ok, JSON.stringify(result.error));
  assert.equal(result.platform, target.os);
  assert.equal(result.arch, target.arch);
  assert.equal(result.name, name);
  assert.deepEqual(result.outputs.map(o => o.format).sort(), [...target.formats].sort());
  for (const {path, sizeBytes, format} of result.outputs) {
    const file = lstatSync(path);
    assert(file.isFile() && file.size > 0 && file.size === sizeBytes, `Invalid package: ${path}`);
    assert.equal(realpathSync(path), realpathSync(join(directory, `${name}.${format}`)));
  }
}

function build(app, platform, version) {
  const {os, arch} = platforms[platform];
  const {name: product, label, ...options} = app;
  const id = product.toLowerCase();
  const name = os === 'linux' ? id : product;
  const icon = resolve('src-tauri', os === 'darwin' ? `icons/${id}.icns`
    : os === 'win32' ? `png/${id}_256.ico` : `png/${id}_512.png`);
  const directory = mkdtempSync(join(tmpdir(), 'shelf-'));
  const config = {
    ...options, name, appVersion: version.slice(1),
    identifier: `io.github.xiechengqi.webapps.${id}`,
    targets: os === 'linux' ? 'deb,appimage' : arch,
    ...(os === 'darwin' && {multiArch: true, hideTitleBar: true}),
    ...(existsSync(icon) && {icon}),
  };
  console.log(`::group::${name} · ${platform}`);
  writeFileSync(join(directory, 'app.json'), JSON.stringify(config));
  const run = spawnSync(process.execPath, [resolve('dist/cli.js'), '--config', 'app.json', '--json'], {
    cwd: directory, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'],
  });
  if (run.error) throw run.error;
  assert.equal(run.status, 0, run.stdout || `Pake failed: ${run.signal}`);
  const result = JSON.parse(run.stdout);
  validateBuild(result, platform, name, directory);
  for (const {path, format} of result.outputs) {
    const output = join('packages', filename(app, platform, format));
    copyFileSync(path, output);
    console.log(output);
  }
  console.log('::endgroup::');
}

if (import.meta.main) {
  const [platform, version] = process.argv.slice(2);
  assert.match(version, stable);
  assert.equal(JSON.parse(readFileSync('package.json')).version, version.slice(1));
  mkdirSync('packages');
  for (const app of apps) build(app, platform, version);
}
