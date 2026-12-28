import test from 'node:test';
import { mkdtempSync, rmSync, writeFileSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';
import { inventory, releaseTag, validateApps } from '../scripts/catalog.mjs';
import { choose } from '../scripts/plan.mjs';
import { saveDraft, superseded, verifyAssets } from '../scripts/publish.mjs';
import { validateBuild } from '../scripts/build.mjs';

const example = { name: 'Example', url: 'https://example.org/' };
const current = { tag_name: 'V3.23.0', published_at: '2026-12-20' };
const newer = { tag_name: 'V3.24.0', published_at: '2027-01-05' };
const newest = { tag_name: 'V3.25.0', published_at: '2027-01-06' };
const built = { tag_name: releaseTag(current.tag_name) };
const started = '2026-12-28';

test('bootstrap ignores prereleases, drafts and unrelated names', () => {
  assert.equal(
    choose(
      [
        { ...newer, draft: true },
        { ...newer, prerelease: true },
        { ...newer, tag_name: 'v3' },
        current,
      ],
      started,
      [],
    ),
    current.tag_name,
  );
});

test('drain missed releases, retry drafts, skip complete runs, rebuild a changed catalog', () => {
  assert.equal(choose([newest, newer, current], started, [built]), newer.tag_name);
  assert.equal(choose([current], started, [{ ...built, draft: true }]), current.tag_name);
  assert.equal(choose([current], started, [built]), undefined);
  const old = { tag_name: releaseTag(current.tag_name, [example, example]) };
  assert.equal(choose([current], started, [old]), current.tag_name);
});

test('reject invalid or conflicting recipes', () => {
  for (const change of [
    { url: 'file:///tmp' },
    { url: 'https://secret@example.org' },
    { name: '../x' },
    { newWindow: 'false' },
    { height: -1 },
    { inject: 'x' },
  ]) {
    assert.throws(() => validateApps([{ ...example, ...change }]));
  }
  assert.throws(() => validateApps([example, { ...example, name: 'example' }]));
});

test('require the exact AppImage in the fresh Linux x64 output directory', (t) => {
  assert.deepEqual(inventory([example]), ['Example-x86_64.AppImage']);
  const dir = mkdtempSync(join(tmpdir(), 'test-build-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'example.AppImage');
  writeFileSync(path, 'app');
  const output = { format: 'AppImage', path, sizeBytes: 3 };
  const run = { ok: true, name: 'example', platform: 'linux', arch: 'x64', outputs: [output] };
  assert.equal(validateBuild(run, 'example', dir), path);
  for (const patch of [
    { ok: false },
    { arch: 'arm64' },
    { platform: 'darwin' },
    { outputs: [] },
    { outputs: [{ ...output, format: 'deb' }] },
    { outputs: [output, { ...output, format: 'deb' }] },
    { outputs: [{ ...output, sizeBytes: 4 }] },
  ]) {
    assert.throws(() => validateBuild({ ...run, ...patch }, 'example', dir));
  }
  const other = join(dir, 'other.AppImage');
  writeFileSync(other, 'app');
  assert.throws(() =>
    validateBuild({ ...run, outputs: [{ ...output, path: other }] }, 'example', dir),
  );
  rmSync(path);
  symlinkSync(other, path);
  assert.throws(() => validateBuild(run, 'example', dir));
  rmSync(path);
  writeFileSync(path, '');
  assert.throws(() =>
    validateBuild({ ...run, outputs: [{ ...output, sizeBytes: 0 }] }, 'example', dir),
  );
});

test('remote files must match name, state, size and digest', () => {
  const asset = { name: 'file', state: 'uploaded', size: 12, digest: 'sha256:abc' };
  const expected = [{ name: 'file', size: 12, sha256: 'abc' }];
  verifyAssets(expected, [asset]);
  for (const patch of [{ name: 'other' }, { state: 'pending' }, { size: 0 }, { digest: null }]) {
    assert.throws(() => verifyAssets(expected, [{ ...asset, ...patch }]));
  }
});

test('workflow or config changes invalidate stale builds but docs and tests do not', () => {
  const changes = (...files) => superseded({ status: 'ahead', files });
  assert(!changes({ filename: 'README.md' }, { filename: 'test/build.test.mjs' }));
  assert(changes({ filename: '.github/workflows/pages.yml' }));
  assert(changes({ filename: 'backup', previous_filename: 'apps.json' }));
  assert(changes({ filename: 'scripts/build.mjs' }));
  assert(changes(...Array(300).fill({ filename: 'doc.md' })));
  assert(superseded({ status: 'diverged', files: [] }));
});

test('use the draft response directly even when the release list lags behind', () => {
  const input = {
    tag: 'pake-V3.23.0-test',
    commit: 'a'.repeat(40),
    title: 'Title',
    notes: 'Notes',
  };
  const draft = { id: 123, draft: true, tag_name: input.tag };
  const calls = [];
  const request = (...args) => {
    calls.push(args);
    return JSON.stringify(draft);
  };
  assert.deepEqual(saveDraft(input, undefined, request), draft);
  assert.equal(calls.length, 1);
  assert.match(calls[0][1], /\/releases$/);
  assert(calls[0].includes('POST'));
  assert(calls[0].includes('draft=true'));
  assert.deepEqual(saveDraft(input, draft, request), draft);
  assert.match(calls[1][1], /\/releases\/123$/);
  assert(calls[1].includes('PATCH'));
  assert.throws(() => saveDraft(input, { ...draft, draft: false }, request));
  assert.equal(calls.length, 2);
});
