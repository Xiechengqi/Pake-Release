import assert from 'node:assert/strict';
import { copyFileSync, cpSync, existsSync, writeFileSync } from 'node:fs';
import {
  filename,
  inventory,
  releaseTag,
  repository,
  sha256,
  upstream,
  validateApps,
} from './catalog.mjs';
import { api, gh, pages } from './github.mjs';
import { verifyAssets } from './publish.mjs';

const repo = `https://github.com/${repository}`;
const pake = `https://github.com/${upstream}`;
const escape = (value) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const icon = (name) =>
  `<svg class="icon" aria-hidden="true"><use href="./icons/ui.svg#${name}"></use></svg>`;

export function loadRelease() {
  const release = api('/releases/latest');
  const assets = [...pages(`/releases/${release.id}/assets`)];
  const manifest = assets.find((file) => file.name === 'manifest.json');
  const sums = assets.find((file) => file.name === 'SHA256SUMS.txt');
  assert(manifest && sums && !release.draft && !release.prerelease, 'Incomplete release');
  const body = gh(
    'api',
    '-H',
    'Accept: application/octet-stream',
    `repos/${repository}/releases/assets/${manifest.id}`,
  );
  assert.equal(manifest.digest, `sha256:${sha256(body)}`);
  const data = JSON.parse(body);
  assert.equal(data.tag, release.tag_name);
  const expected = [
    ...data.installers,
    { name: manifest.name, size: Buffer.byteLength(body), sha256: sha256(body) },
  ];
  const checksums = expected.map((f) => `${f.sha256}  ${f.name}\n`).join('');
  verifyAssets(
    [
      ...expected,
      { name: sums.name, size: Buffer.byteLength(checksums), sha256: sha256(checksums) },
    ],
    assets,
  );
  return { ...data, date: release.published_at.slice(0, 10) };
}

// Commands and download buttons always use the same immutable release URL.
export function installCommand(base, name, file, digest) {
  return `(
  tmp=$(mktemp) || exit 1
  trap 'rm -f "$tmp"' EXIT
  base='${base}'
  curl -fL "$base/${file}" -o "$tmp" &&
  echo "${digest}  $tmp" | sha256sum -c - &&
  install -Dm755 "$tmp" "$HOME/Applications/${name}.AppImage"
)`;
}

function highlight(code) {
  const tokens = /('[^']*'|"[^"]*"|\b(?:mktemp|exit|trap|curl|echo|sha256sum|install)\b)/g;
  return code
    .split(tokens)
    .map((text, index) => {
      if (index % 2 === 0) return escape(text);
      const type = /^['"]/.test(text) ? 'string' : 'binary';
      return `<span class="${type}">${escape(text)}</span>`;
    })
    .join('');
}

function copyButton(id, description, title = '') {
  return `<button class="copy interactive" data-copy="${id}" title="复制${description}" aria-label="${title || '复制'} ${description}">
    ${icon('copy')}${title ? `<span>${title}</span>` : ''}
  </button>`;
}

function logo(app) {
  const file = `icons/${app.name.toLowerCase()}.png`;
  return existsSync(`site/${file}`)
    ? `<img class="avatar" src="./${file}" width="38" height="38" alt="">`
    : `<span class="avatar initial" aria-hidden="true">${app.name[0]}</span>`;
}

function row(app, asset, base, version) {
  const { name, label = name, url } = app;
  const id = name.toLowerCase();
  const domain = new URL(url).hostname.replace(/^www\./, '');
  const sum = asset.sha256;
  const size = (asset.size / 1048576).toFixed(1);
  const command = installCommand(base, name, asset.name, sum);
  return `<article id="${id}" class="app" data-name="${name}">
    <div class="line">
      <div class="identity">
        ${logo(app)}
        <div>
          <h2>${escape(label)}</h2>
          <a class="domain" href="${escape(url)}" target="_blank" rel="noopener noreferrer">${domain}${icon('arrow-up-right')}</a>
        </div>
      </div>
      <span class="version">v${version.slice(1)}</span>
      <span class="size">${size} MiB</span>
      <div class="sum">
        <code title="${sum}"><span class="compact">${sum.slice(0, 8)}…${sum.slice(-6)}</span><span id="sha-${id}" class="full">${sum}</span></code>
        ${copyButton(`sha-${id}`, `${name} SHA-256`)}
      </div>
      <div class="actions">
        <button class="toggle interactive" aria-expanded="true" aria-controls="panel-${id}" aria-label="${name} 安装命令">${icon('terminal')}安装命令${icon('chevron-down')}</button>
        <a class="download" href="${base}/${asset.name}" aria-label="下载 ${name} AppImage">${icon('download')}下载</a>
      </div>
    </div>
    <div class="panel" id="panel-${id}">
      <div class="shell">
        <div class="shell-head">
          <span>${icon('square-terminal')} Bash</span>
          ${copyButton(`cmd-${id}`, `${name} 安装命令`, '复制命令')}
        </div>
        <pre tabindex="0"><code id="cmd-${id}">${highlight(command)}</code></pre>
      </div>
      <div class="run">
        <span>启动</span>
        <code id="run-${id}">~/Applications/<wbr>${name}.AppImage</code>
        ${copyButton(`run-${id}`, `${name} 启动命令`)}
        <a class="permalink" href="#${id}" aria-label="固定链接 ${name}">${icon('link')}<span>固定链接</span></a>
      </div>
    </div>
  </article>`;
}

export function render(data) {
  const { version, tag, source, commit, date, apps, installers } = data;
  validateApps(apps);
  assert.equal(tag, releaseTag(version, apps));
  assert.match(source, /^[0-9a-f]{40}$/);
  assert.match(commit, /^[0-9a-f]{40}$/);
  assert.match(date, /^\d{4}-\d\d-\d\d$/);
  assert.deepEqual(installers.map((f) => f.name).sort(), inventory(apps).sort());
  for (const file of installers) {
    assert.match(file.sha256, /^[0-9a-f]{64}$/);
    assert(Number.isSafeInteger(file.size) && file.size > 0);
  }
  const base = `${repo}/releases/download/${tag}`;
  const files = new Map(installers.map((f) => [f.name, f]));
  const list = apps.map((app) => row(app, files.get(filename(app)), base, version)).join('\n');
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <title>Linux 应用安装包 · Pake-Release</title>
  <meta name="description" content="Linux x64 AppImage 下载与安装。查看每个桌面网页应用的安装命令、构建版本和 SHA-256 校验值。">
  <link rel="icon" href="./logo.svg">
  <link rel="stylesheet" href="./tokens.css">
  <link rel="stylesheet" href="./style.css">
  <script defer src="./app.js"></script>
</head>
<body>
<header class="mast">
  <nav class="wrap" aria-label="主导航">
    <a class="brand" href="./"><img src="./logo.svg" alt="" width="30" height="30">Pake-Release</a>
    <button class="search interactive" aria-label="搜索应用 Ctrl K" aria-haspopup="dialog" aria-keyshortcuts="Control+k Meta+k">
      ${icon('search')}<span>搜索应用</span><kbd aria-hidden="true">Ctrl K</kbd>
    </button>
    <a class="history" href="${repo}/releases" aria-label="历史版本">${icon('history')}<span>历史版本</span></a>
    <a class="source" href="${repo}" aria-label="GitHub 仓库">${icon('github')}<span>GitHub</span></a>
    <button class="theme interactive" aria-label="切换深浅主题">${icon('moon')}${icon('sun')}</button>
  </nav>
</header>
<main class="wrap">
  <div class="intro">
    <div>
      <h1>Linux 应用安装包</h1>
      <p class="meta"><span>${icon('linux')}x86_64</span><i></i>AppImage<i></i><a href="${pake}/releases/tag/${version}">${icon('tag')}Pake ${version}${icon('arrow-up-right')}</a></p>
    </div>
    <div class="release">
      <time datetime="${date}">${icon('calendar')}${date}</time>
      <a href="${base}/SHA256SUMS.txt">${icon('shield-check')}校验清单${icon('arrow-up-right')}</a>
    </div>
  </div>
  <section class="catalog" aria-label="应用列表">
    <div class="line headings" aria-hidden="true">
      <span>应用 <span class="count">(${apps.length})</span></span><span>构建版本</span><span>文件大小</span><span>SHA-256</span><span>操作</span>
    </div>
    ${list}
  </section>
  <aside>${icon('info')}<p>命令会先校验 SHA-256，再安装到 <code>~/Applications</code>。更新会替换同名文件，无需 sudo。<a href="${repo}#运行要求">运行要求${icon('arrow-up-right')}</a></p></aside>
</main>
<footer class="wrap">
  <span>由 <a href="${pake}">Pake</a> 打包的非官方社区版本</span>
  <div><a href="${pake}/commit/${source}">Pake ${source.slice(0, 7)}</a>
  <a href="${repo}/tree/${commit}">构建源码</a>
  <a href="${base}/manifest.json">manifest.json${icon('arrow-up-right')}</a></div>
</footer>
<dialog aria-label="搜索应用">
  <div class="field">${icon('search')}<input type="search" aria-label="名称或域名" autocomplete="off" placeholder="搜索应用或域名" autofocus>
    <button aria-label="关闭搜索">${icon('x')}</button>
  </div>
  <div class="results"></div>
  <p class="empty" hidden>没有匹配的应用，试试名称或域名。</p>
  <div class="hints"><span>↑ ↓ 选择</span><span>Enter 查看安装命令</span><span>Esc 关闭</span></div>
</dialog>
<div role="status" aria-live="polite"></div>
</body>
</html>`;
}

export function generate(data, output = 'dist') {
  const html = render(data);
  cpSync('site', output, { recursive: true });
  copyFileSync('tokens.css', `${output}/tokens.css`);
  writeFileSync(`${output}/index.html`, html);
}

if (import.meta.main) generate(loadRelease());
