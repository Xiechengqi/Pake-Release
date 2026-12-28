import assert from 'node:assert/strict';
import { lstatSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { apps, inventory, releaseTag, repository, sha256, upstream } from './catalog.mjs';
import { api, gh, pages } from './github.mjs';

function describe(name) {
  const path = `packages/${name}`;
  const file = lstatSync(path);
  assert(file.isFile() && file.size > 0, `Empty or invalid file: ${path}`);
  return {name, size: file.size, sha256: sha256(readFileSync(path))};
}

export function verifyAssets(expected, remote) {
  assert.equal(remote.length, expected.length);
  for (const file of expected) {
    const asset = remote.find(a => a.name === file.name);
    assert(asset && asset.state === 'uploaded', `Missing asset: ${file.name}`);
    assert.equal(asset.size, file.size, file.name);
    assert.equal(asset.digest, `sha256:${file.sha256}`, file.name);
  }
}

if (import.meta.main) {
  const [version, source] = process.argv.slice(2);
  const tag = releaseTag(version);
  const commit = process.env.GITHUB_SHA;
  const files = inventory(apps).sort();
  assert.deepEqual(readdirSync('packages').sort(), files);
  const installers = files.map(describe);
  const manifest = {version, source, commit, tag, apps, installers};
  writeFileSync('packages/manifest.json', JSON.stringify(manifest, null, 2) + '\n');
  const assets = [...installers, describe('manifest.json')];
  writeFileSync('packages/SHA256SUMS.txt', assets.map(f => `${f.sha256}  ${f.name}\n`).join(''));
  assets.push(describe('SHA256SUMS.txt'));

  const notes = [
    `[安装命令和校验值](https://${repository.split('/')[0].toLowerCase()}.github.io/${repository.split('/')[1]}/) · [构建记录](https://github.com/${repository}/actions/runs/${process.env.GITHUB_RUN_ID})`,
    `基于 [Pake ${version}](https://github.com/${upstream}/commit/${source}) 的独立社区构建。共 ${apps.length} 款应用、${files.length} 个安装包。`,
    'macOS 通用 DMG 仅使用临时签名，未经 Apple 公证。Windows MSI 未签名。安装前请核对 SHA256SUMS.txt。',
  ].join('\n\n');

  // Only resume our own draft. Published tags are never overwritten.
  const release = (...args) => gh('release', ...args, '--repo', repository);
  const find = () => [...pages('/releases')].find(r => r.tag_name === tag);
  let draft = find();
  if (!draft) {
    release('create', tag, '--target', commit, '--draft', '--title', `桌面应用 · Pake ${version}`, '--notes', notes);
    draft = find();
  }
  assert(draft?.draft, 'Expected an unpublished draft');
  release('edit', tag, '--target', commit, '--notes', notes);
  release('upload', tag, '--clobber', ...assets.map(f => `packages/${f.name}`));
  verifyAssets(assets, [...pages(`/releases/${draft.id}/assets`)]);
  release('edit', tag, '--draft=false', '--latest');
  const published = api(`/releases/tags/${tag}`);
  assert(!published.draft && published.id === draft.id);
  console.log(published.html_url);
}
