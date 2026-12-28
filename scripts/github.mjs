import { execFileSync } from 'node:child_process';
import { repository } from './catalog.mjs';

export function gh(...args) {
  return execFileSync('gh', args, {encoding: 'utf8', maxBuffer: 32 * 1024 * 1024});
}

export function api(path, repo = repository) {
  return JSON.parse(gh('api', `repos/${repo}${path}`));
}

export function* pages(path, repo = repository, size = 50) {
  for (let page = 1; ; page++) {
    const batch = api(`${path}?per_page=${size}&page=${page}`, repo);
    yield* batch;
    if (batch.length < size) break;
  }
}
