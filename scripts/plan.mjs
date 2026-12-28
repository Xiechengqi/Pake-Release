import assert from 'node:assert/strict';
import { appendFileSync } from 'node:fs';
import { releaseTag, stable, upstream } from './catalog.mjs';
import { api, pages } from './github.mjs';

// Start with the release current at repository creation. Drain later releases
// in publication order, even if several arrived between two scheduled runs.
export function choose(releases, created, published) {
  const queue = [];
  for (const r of releases) {
    if (r.draft || r.prerelease || !stable.test(r.tag_name)) continue;
    queue.push(r);
    if (r.published_at <= created) break;
  }
  queue.sort((a, b) => a.published_at.localeCompare(b.published_at));
  const tags = new Set(published.filter(r => !r.draft && !r.prerelease).map(r => r.tag_name));
  const missing = queue.find(r => ![...tags].some(t => t.startsWith(`pake-${r.tag_name}-`)));
  const latest = queue.at(-1);
  if (missing) return missing.tag_name;
  if (latest && !tags.has(releaseTag(latest.tag_name))) return latest.tag_name;
}

if (import.meta.main) {
  const version = choose(pages('/releases', upstream, 10), api('').created_at, [...pages('/releases')]);
  if (version) {
    const { sha } = api(`/commits/${version}`, upstream);
    assert.match(sha, /^[\da-f]{40}$/);
    console.log(`Build ${version} at ${sha} as ${releaseTag(version)}`);
    appendFileSync(process.env.GITHUB_OUTPUT, `version=${version}\nsource=${sha}\n`);
  } else {
    console.log('All stable Pake releases and the current catalog are covered.');
  }
}
