# Pake-Release

[应用安装页](https://xiechengqi.github.io/Pake-Release/) · [下载 AppImage](https://github.com/Xiechengqi/Pake-Release/releases/latest) · [手动打包网页应用](https://github.com/Xiechengqi/Pake-Release/actions/workflows/manual.yml) · [构建记录](https://github.com/Xiechengqi/Pake-Release/actions/workflows/build.yml) · [应用清单](apps.json)

把清单中的网页封装为 **Linux x64（x86_64）AppImage**。每当 [tw93/Pake](https://github.com/tw93/Pake/releases) 发布稳定版，GitHub Actions 会用该版本的源码重新打包。仓库独立维护，与 Pake 项目及各网站均无隶属关系。

## 安装与更新

1. 在[安装页](https://xiechengqi.github.io/Pake-Release/)选择应用，或按 `Ctrl K` 搜索名称和域名。每一行都有固定链接，例如 [DeepSeek](https://xiechengqi.github.io/Pake-Release/#deepseek)。
2. 展开「安装命令」，阅读并复制到 Bash。命令会下载指定版本，校验 SHA-256，成功后写入 `~/Applications/<名称>.AppImage` 并添加执行权限。更新会替换同名文件，无需 `sudo`。
3. 复制「启动」旁的命令运行。卸载时删除对应 AppImage 即可，网站数据可能仍保留在用户目录。

也可以从同一版 Release 下载单个应用和 `SHA256SUMS.txt`。以 ChatGPT 为例，在下载目录运行以下命令。校验通过才会启动。

```bash
grep '  ChatGPT-x86_64[.]AppImage$' SHA256SUMS.txt | sha256sum -c - &&
  chmod +x ChatGPT-x86_64.AppImage &&
  ./ChatGPT-x86_64.AppImage
```

### 运行要求

- 需要 x86_64 Linux 图形桌面和网络连接。构建环境为 Ubuntu 24.04，旧系统可能缺少兼容版本的 glibc 或 WebKitGTK 组件。
- 安装命令使用 Bash、curl 和 GNU coreutils。若系统提示缺少 FUSE，可尝试 `~/Applications/ChatGPT.AppImage --appimage-extract-and-run`。参见 [AppImage 的 FUSE 说明](https://docs.appimage.org/user-guide/troubleshooting/fuse.html) 和 [Pake 的 Linux 常见问题](https://github.com/tw93/Pake/blob/main/docs/faq.md)。
- 网页、登录方式和第三方授权由各网站控制。版本号表示构建所用的 Pake 版本。SHA-256 用于检测传输错误或文件不一致，无法代替独立的代码签名。

## 手动打包网页应用

有仓库写权限的用户可打开 [Actions → 手动打包网页应用](https://github.com/Xiechengqi/Pake-Release/actions/workflows/manual.yml)，点击 **Run workflow** 并选择 `main`。

| 场景 | 应用名 | 公开 HTTPS 网址 |
| --- | --- | --- |
| 临时打包一个新网站 | `Excalidraw` | `https://excalidraw.com/` |
| 单独重打清单里的应用 | `DeepSeek` | 留空，沿用 `apps.json` 中的配置 |

新应用名使用英文字母开头的 1–48 位字母和数字。宽度和高度可选，单位为像素。**公开仓库的运行日志和产物可以被他人查看，请勿填写私密链接或令牌。**

工作流使用 Pake 最新稳定版，仅打包这一个 Linux x64 AppImage。完成后在运行摘要中下载压缩包，解压后按摘要命令校验并运行。压缩包包含 AppImage 和 `SHA256SUMS.txt`，保留 14 天。手动打包不会修改清单、Release 或安装页。

也可从 GitHub CLI 触发同一个工作流。

```bash
gh workflow run manual.yml --repo Xiechengqi/Pake-Release --ref main \
  -f name=Excalidraw -f url=https://excalidraw.com/
```

## 管理应用

编辑 [apps.json](apps.json) 数组并推送到 `main`。示例条目如下。

```json
{
  "name": "Excalidraw",
  "label": "Excalidraw 白板",
  "url": "https://excalidraw.com/",
  "width": 1360,
  "height": 900,
  "enableFind": true
}
```

| 字段 | 用途 |
| --- | --- |
| `name` | 必填。以英文字母开头的 1–48 位字母数字，忽略大小写后必须唯一。用于包名、安装路径和页面锚点。 |
| `url` | 必填。可公开的 HTTPS 网址。不要提交令牌、内网地址或包含个人信息的链接。 |
| `label` | 安装页显示名称，默认采用 `name`。 |
| `width`、`height` | 初始窗口尺寸，单位为像素，正整数。 |
| `newWindow`、`incognito`、`enableFind` | 可选布尔值，对应 Pake 的新窗口、隐私模式和页内查找。 |

打包优先使用目标 Pake 版本中 `src-tauri/png/<小写名称>_512.png`，否则由 CLI 获取图标。页面读取 `site/icons/<小写名称>.png`，缺少时显示首字母。修改清单会重新构建当前稳定版的整组应用。移除条目不影响历史 Release 中的下载。

## 自动发布流程

| 环节 | 行为 |
| --- | --- |
| [检查版本](scripts/plan.mjs) | 每小时第 23 分钟（UTC）检查上游 GitHub Releases。只接收已发布、非预发布、标签符合 `V数字.数字.数字` 的版本。首次从建仓时的稳定版开始，之后按发布时间补齐，每次处理一版。 |
| [编译](.github/workflows/build.yml) | 把标签解析到完整提交 SHA。仅在只读任务中检出 Pake 源码，复用上游的环境配置，执行 `pnpm run cli:build`。Ubuntu 24.04 x64 上逐个应用运行 `--config … --targets appimage --json`，共用 Cargo 缓存，输出目录彼此独立。 |
| [检查文件](scripts/build.mjs) | 要求退出码、平台、架构、格式、实际文件路径和字节数都匹配。再检查 ELF 架构和 AppImage 的 `AppRun` 入口。任何应用失败都会阻止整批发布。 |
| [发布](scripts/publish.mjs) | 仅发布任务拥有仓库写权限。若打包期间清单、构建脚本或工作流已改变，交给下一次检查重建。直接使用 GitHub 创建草稿时返回的 ID，在草稿中上传 AppImage、`manifest.json` 和 `SHA256SUMS.txt`，逐项比对 GitHub 返回的文件名、状态、字节数和摘要，全部通过才公开。标签包含 Pake 版本和清单摘要，已发布文件不覆盖。 |
| [部署](.github/workflows/pages.yml) | 发布完成后直接调用 Pages 工作流。根据已发布清单生成纯静态 HTML、CSS、JavaScript 和本地字体图标。网页使用固定版本下载地址，无需在浏览器请求 API。仅修改站点文件也能单独部署。 |

跨仓库的 `release` 事件不会自动发往本仓库，因此采用定时检查，无需让上游配置 webhook 或提供个人令牌。GitHub 的调度可能延迟，公开仓库连续 60 天无活动时定时工作流可能被停用。可在 Actions 中重新启用并手动执行 **Build apps**，它会继续检查漏掉的版本。若仅部署失败，重跑 **Publish Pages** 即可。

### 为什么从标签对应的源码构建

- [Pake 发布流程](https://github.com/tw93/Pake/blob/main/.github/workflows/release.yml) 从自己的 `default_app_list.json` 读取应用，并可能在全部文件上传前就创建 Release。本仓库使用自己的清单，独立编译，无需等上游安装包上传。
- [npm 发布](https://github.com/tw93/Pake/blob/main/.github/workflows/npm-publish.yml) 独立运行，也可以只发 npm 修复版。直接跟踪 GitHub Release 对应的提交可以避免 npm 时间差和浮动版本。
- [Pake 的组合 Action](https://github.com/tw93/Pake/blob/main/action.yml) 没有开放 `targets` 输入。Ubuntu 的默认目标包含 DEB 和 AppImage，且多格式打包允许部分成功。这里显式指定单一目标并核对 CLI 的结构化结果。
- 安装包由 GitHub Releases 托管。Pages 只保存页面和静态资源。每个 `manifest.json` 都记录上游提交、本仓库提交、应用清单和各包 SHA-256。

## 本地验证

使用 Node.js 24、GitHub CLI 和 Bash。站点生成不需要安装 npm 依赖。测试可离线运行，生成正式页面时需要通过已登录的 `gh` 读取本仓库最新公开 Release。

```bash
node --test
node scripts/site.mjs
python3 -m http.server 8000 --directory dist
```

浏览器访问 [localhost:8000](http://localhost:8000)。新建同类仓库时，将 Settings → Pages → Source 设为 GitHub Actions。使用内置 `GITHUB_TOKEN` 即可。

## 静态资源

- 应用图标缩放自 [Pake V3.23.0 的图标目录](https://github.com/tw93/Pake/tree/V3.23.0/src-tauri/png)，相应商标归各权利人所有。参见上游 [许可证](https://github.com/tw93/Pake/blob/V3.23.0/LICENSE) 与 [输出例外](https://github.com/tw93/Pake/blob/V3.23.0/LICENSE-EXCEPTION)。
- 界面图标使用 [Lucide](site/icons/lucide-LICENSE.txt)，GitHub 与 Linux 标志来自 [Font Awesome Free](site/icons/fontawesome-LICENSE.txt)（CC BY 4.0），已合并为 SVG sprite。
- [Inter](site/fonts/inter-LICENSE.txt)、[Space Grotesk](site/fonts/space-grotesk-LICENSE.txt)、[JetBrains Mono](site/fonts/jetbrains-mono-LICENSE.txt) 经 Fontsource 提供，均按 SIL OFL 分发。
