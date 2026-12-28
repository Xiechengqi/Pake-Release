import assert from 'node:assert/strict';
import { appendFileSync, readFileSync } from 'node:fs';
import { buildApps } from './build.mjs';
import { apps, stable, upstream, validateApps } from './catalog.mjs';
import { api } from './github.mjs';

export function manualApp({ name, url = '', width = '', height = '' }, catalog = apps) {
  name = name.trim();
  url = url.trim();
  assert(name, 'An app name is required.');
  const preset = catalog.find(
    (app) => app.name.toLowerCase() === name.toLowerCase() || app.label === name,
  );
  assert(
    url || preset,
    'Unknown app name. Supply a public HTTPS URL or use a name from apps.json.',
  );
  const selected = url ? { name, url } : { ...preset };
  if (url) {
    assert(/^https:\/\/[^\s]+$/i.test(url), 'Enter a complete HTTPS URL without spaces.');
  }
  for (const [key, value] of Object.entries({ width, height })) {
    if (value.trim()) {
      assert(/^\d+$/.test(value.trim()), `Invalid ${key}: expected pixels as a positive integer.`);
      selected[key] = Number(value);
    }
  }
  return validateApps([selected])[0];
}

export function resolvePake(request = api) {
  const { tag_name: version, draft, prerelease } = request('/releases/latest', upstream);
  assert(!draft && !prerelease && stable.test(version), 'Expected a stable Pake release.');
  const { sha } = request(`/commits/${version}`, upstream);
  assert.match(sha, /^[\da-f]{40}$/);
  return { version, source: sha };
}

if (import.meta.main) {
  // Read the dispatch event as data, keeping URLs and names out of shell scripts.
  const { inputs } = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  const app = manualApp(inputs);
  if (process.argv[2] === 'plan') {
    const { version, source } = resolvePake();
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      `name=${app.name}\nversion=${version}\nsource=${source}\n`,
    );
  } else {
    assert.equal(process.argv[2], 'build');
    assert.equal(app.name, process.env.APP_NAME);
    buildApps(process.env.VERSION, [app]);
  }
}
