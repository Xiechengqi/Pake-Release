import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { appendFileSync, lstatSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { apps, inventory, releaseTag, repository, sha256, upstream } from './catalog.mjs';
import { api, gh, pages } from './github.mjs';

function describe(name) {
  const path = `packages/${name}`;
  const file = lstatSync(path);
  assert(file.isFile() && file.size > 0, `Empty or invalid file: ${path}`);
  return { name, size: file.size, sha256: sha256(readFileSync(path)) };
}

export function verifyAssets(expected, remote) {
  assert.equal(remote.length, expected.length);
  for (const file of expected) {
    const asset = remote.find((a) => a.name === file.name);
    assert(asset && asset.state === 'uploaded', `Missing asset: ${file.name}`);
    assert.equal(asset.size, file.size, file.name);
    assert.equal(asset.digest, `sha256:${file.sha256}`, file.name);
  }
}

// Changes to workflows can prevent the Actions token from tagging old commits.
// Do not publish obsolete build inputs or assume truncated comparisons are safe.
export function superseded(diff) {
  return (
    diff.status !== 'ahead' ||
    diff.files.length >= 300 ||
    diff.files.some((file) =>
      [file.filename, file.previous_filename].some(
        (path) =>
          path &&
          (path.startsWith('.github/workflows/') ||
            path === 'apps.json' ||
            /^scripts\/(build|catalog|github|plan|publish)\.mjs$/.test(path)),
      ),
    )
  );
}

function stale(commit) {
  const head = api('/git/ref/heads/main').object.sha;
  return head !== commit && superseded(api(`/compare/${commit}...${head}`));
}

export function saveDraft({ tag, commit, title, notes }, previous, request = gh) {
  assert(
    !previous || (previous.draft && previous.tag_name === tag),
    'Never overwrite a published tag',
  );
  const path = `repos/${repository}/releases` + (previous ? `/${previous.id}` : '');
  // The list endpoint can still be cached immediately after a successful POST.
  const draft = JSON.parse(
    request(
      'api',
      path,
      '--method',
      previous ? 'PATCH' : 'POST',
      '-f',
      `tag_name=${tag}`,
      '-f',
      `target_commitish=${commit}`,
      '-F',
      'draft=true',
      '-f',
      `name=${title}`,
      '-f',
      `body=${notes}`,
    ),
  );
  assert(draft.draft && draft.tag_name === tag && Number.isSafeInteger(draft.id));
  return draft;
}

async function waitForGitHub(operation) {
  for (const ms of [1000, 3000, 6000]) {
    try {
      return operation();
    } catch (error) {
      console.warn(`Waiting for GitHub to update: ${error.message}`);
      await delay(ms);
    }
  }
  return operation();
}

async function publish() {
  const [version, source] = process.argv.slice(2);
  const tag = releaseTag(version);
  const commit = process.env.GITHUB_SHA;
  if (stale(commit)) {
    console.log('Build inputs or workflows changed. Leave publication to the next main run.');
    return;
  }
  const files = inventory(apps).sort();
  assert.deepEqual(readdirSync('packages').sort(), files);
  const installers = files.map(describe);
  const manifest = { version, source, commit, tag, apps, installers };
  writeFileSync('packages/manifest.json', JSON.stringify(manifest, null, 2) + '\n');
  const assets = [...installers, describe('manifest.json')];
  writeFileSync('packages/SHA256SUMS.txt', assets.map((f) => `${f.sha256}  ${f.name}\n`).join(''));
  assets.push(describe('SHA256SUMS.txt'));

  const notes = [
    `[安装命令和校验值](https://${repository.split('/')[0].toLowerCase()}.github.io/${repository.split('/')[1]}/) · [构建记录](https://github.com/${repository}/actions/runs/${process.env.GITHUB_RUN_ID})`,
    `基于 [Pake ${version}](https://github.com/${upstream}/commit/${source}) 的独立社区构建。共 ${files.length} 个 Linux x64 AppImage。`,
    '下载后请用 SHA256SUMS.txt 校验文件，再添加执行权限并运行。',
  ].join('\n\n');

  const previous = [...pages('/releases')].find((r) => r.tag_name === tag);
  const draft = saveDraft({ tag, commit, title: `桌面应用 · Pake ${version}`, notes }, previous);
  const endpoint = `/releases/${draft.id}`;
  await waitForGitHub(() => {
    assert(api(endpoint).draft, 'Release must remain a draft while uploading');
    gh(
      'release',
      'upload',
      tag,
      '--repo',
      repository,
      '--clobber',
      ...assets.map((f) => `packages/${f.name}`),
    );
  });
  await waitForGitHub(() => verifyAssets(assets, [...pages(`${endpoint}/assets`)]));
  const published = JSON.parse(
    gh(
      'api',
      `repos/${repository}${endpoint}`,
      '--method',
      'PATCH',
      '-F',
      'draft=false',
      '-f',
      'make_latest=true',
    ),
  );
  assert(!published.draft && published.id === draft.id);
  await waitForGitHub(() => assert.equal(api('/releases/latest').id, published.id));
  appendFileSync(process.env.GITHUB_OUTPUT, 'published=true\n');
  console.log(published.html_url);
}

if (import.meta.main) await publish();
