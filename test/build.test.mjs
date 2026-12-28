import test from 'node:test';
import assert from 'node:assert/strict';
import { inventory, releaseTag, validateApps } from '../scripts/catalog.mjs';
import { choose } from '../scripts/plan.mjs';
import { verifyAssets } from '../scripts/publish.mjs';
import { validateBuild } from '../scripts/build.mjs';

const example = {name: 'Example', url: 'https://example.org/'};
const current = {tag_name: 'V3.23.0', published_at: '2026-12-20'};
const newer = {tag_name: 'V3.24.0', published_at: '2027-01-05'};
const newest = {tag_name: 'V3.25.0', published_at: '2027-01-06'};
const built = {tag_name: releaseTag(current.tag_name)};
const started = '2026-12-28';

test('bootstrap ignores prereleases, drafts and unrelated names', () => {
  assert.equal(choose([{...newer, draft: true}, {...newer, prerelease: true},
    {...newer, tag_name: 'v3'}, current], started, []), current.tag_name);
});

test('drain missed releases, retry drafts, skip complete runs, rebuild a changed catalog', () => {
  assert.equal(choose([newest, newer, current], started, [built]), newer.tag_name);
  assert.equal(choose([current], started, [{...built, draft: true}]), current.tag_name);
  assert.equal(choose([current], started, [built]), undefined);
  const old = {tag_name: releaseTag(current.tag_name, [example, example])};
  assert.equal(choose([current], started, [old]), current.tag_name);
});

test('reject invalid or conflicting recipes', () => {
  for (const change of [{url: 'file:///tmp'}, {url: 'https://secret@example.org'},
    {name: '../x'}, {newWindow: 'false'}, {height: -1}, {inject: 'x'}]) {
    assert.throws(() => validateApps([{...example, ...change}]));
  }
  assert.throws(() => validateApps([example, {...example, name: 'example'}]));
});

test('accept only a single Linux x64 AppImage, even on CLI success', () => {
  assert.deepEqual(inventory([example]), ['Example-x86_64.AppImage']);
  const run = {ok: true, name: 'app', platform: 'linux', arch: 'x64',
    outputs: [{format: 'AppImage'}]};
  for (const patch of [{arch: 'arm64'}, {platform: 'darwin'}, {outputs: []},
    {outputs: [{format: 'deb'}]}, {outputs: [...run.outputs, {format: 'deb'}]}]) {
    assert.throws(() => validateBuild({...run, ...patch}, 'app', '.'));
  }
});

test('remote files must match name, state, size and digest', () => {
  const asset = {name: 'file', state: 'uploaded', size: 12, digest: 'sha256:abc'};
  const expected = [{name: 'file', size: 12, sha256: 'abc'}];
  verifyAssets(expected, [asset]);
  for (const patch of [{name: 'other'}, {state: 'pending'}, {size: 0}, {digest: null}]) {
    assert.throws(() => verifyAssets(expected, [{...asset, ...patch}]));
  }
});
