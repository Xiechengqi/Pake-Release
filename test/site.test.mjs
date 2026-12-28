import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { filename, releaseTag, sha256 } from '../scripts/catalog.mjs';
import { installCommand, render } from '../scripts/site.mjs';

const apps = [{ name: 'NotePad', label: '<Notes>', url: 'https://example.org/?a=1&b=2' }];
const version = 'V3.23.0';
const file = filename(apps[0]);
const digest = sha256('test');
const manifest = {
  apps,
  version,
  date: '2026-12-20',
  tag: releaseTag(version, apps),
  source: 'a'.repeat(40),
  commit: 'b'.repeat(40),
  installers: [{ name: file, size: 4, sha256: digest }],
};

test('static links, commands and SHA-256 are tied to the validated release', () => {
  const html = render(manifest);
  assert(html.includes(`/releases/download/${manifest.tag}/${file}`));
  assert(html.includes(`$base/${file}`));
  assert(!html.includes('/latest/download/'));
  assert(html.includes(`${digest}  $tmp`));
  assert(html.includes('&lt;Notes&gt;'));
  assert(html.includes('a=1&amp;b=2'));
  assert(html.includes('~/Applications/<wbr>NotePad.AppImage'));
  assert(!html.includes('.deb'));
  assert.throws(() => render({ ...manifest, installers: [] }));
  assert.throws(() => render({ ...manifest, tag: 'wrong-tag' }));
  assert.throws(() =>
    render({ ...manifest, installers: [{ name: file, size: 4, sha256: 'oops' }] }),
  );
});

test('installation verifies bytes first, never overwrites on mismatch or failed download', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'test install-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const destination = join(dir, 'Applications/NotePad.AppImage');
  const source = join(dir, file);
  const url = new URL('file://' + dir).href;
  const command = installCommand(url, apps[0].name, file, digest);
  const install = () =>
    spawnSync('bash', ['-c', command], {
      env: { HOME: dir, TMPDIR: dir, PATH: process.env.PATH },
      encoding: 'utf8',
    });
  writeFileSync(source, 'test');
  const good = install();
  assert.equal(good.status, 0, good.stderr);
  assert.equal(statSync(destination).mode & 0o777, 0o755);
  writeFileSync(source, 'modified');
  assert.notEqual(install().status, 0);
  assert.equal(readFileSync(destination, 'utf8'), 'test');
  rmSync(source);
  assert.notEqual(install().status, 0);
  assert.equal(readFileSync(destination, 'utf8'), 'test');
});
