import assert from 'node:assert/strict';
import test from 'node:test';
import { manualApp, resolvePake } from '../scripts/manual.mjs';

const preset = {
  name: 'Draw',
  label: '白板',
  url: 'https://example.org/',
  width: 980,
  height: 720,
  enableFind: true,
};

test('build one custom HTTPS app without importing unrelated catalog settings', () => {
  const url = 'https://example.com/board?board=1&theme=dark#view';
  assert.deepEqual(manualApp({ name: ' Draw ', url, width: '1280', height: '800' }, [preset]), {
    name: 'Draw',
    url,
    width: 1280,
    height: 800,
  });
  assert.deepEqual(manualApp({ name: 'MyApp', url }, []), { name: 'MyApp', url });
});

test('blank URL selects the named recipe, with optional per-run dimensions', () => {
  assert.deepEqual(manualApp({ name: 'draw', url: '' }, [preset]), preset);
  assert.deepEqual(manualApp({ name: '白板', width: '1400', height: '' }, [preset]), {
    ...preset,
    width: 1400,
  });
  assert.equal(preset.width, 980);
});

test('reject invalid manual input before fetching or compiling Pake', () => {
  const app = { name: 'Board', url: 'https://example.com/' };
  for (const change of [
    { name: '' },
    { name: '../asset' },
    { name: 'Draw\nid=bad' },
    { url: ' ' },
    { url: 'http://example.com/' },
    { url: 'https://foo:bar@example.com' },
    { url: 'https://example.com/\nmalformed' },
    { url: 'file:///tmp/app' },
    { width: '0' },
    { height: '1.5' },
    { height: '-1' },
    { width: '12px' },
  ]) {
    assert.throws(() => manualApp({ ...app, ...change }, [preset]));
  }
});

test('resolve the latest stable Pake version to a commit independently of past builds', () => {
  const version = 'V3.23.0';
  const source = 'a'.repeat(40);
  const result = resolvePake((path, repo) => {
    assert.equal(repo, 'tw93/Pake');
    if (path === '/releases/latest') return { tag_name: version };
    assert.equal(path, '/commits/' + version);
    return { sha: source };
  });
  assert.deepEqual(result, { version, source });
  for (const patch of [{ draft: true }, { prerelease: true }, { tag_name: 'main' }]) {
    assert.throws(() => resolvePake(() => ({ tag_name: version, ...patch })));
  }
  assert.throws(() => resolvePake(() => ({ tag_name: version, sha: 'bad' })));
});
