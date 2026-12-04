# 文档与项目结构

[项目首页](../README.md) · [v2.0.2 正式发行](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/releases/tag/v2.0.2)

## 文档入口

| 使用场景 | 文档 |
| --- | --- |
| 比赛导播、数据接入、实名显示、打星名次与 OBS | [竞赛直播台](live-board.md) |
| HTML 揭榜、完赛检查、比赛包、合并双榜与颁奖 | [网页揭榜](resolver-integration.md) |
| 桌面投屏、快捷键、奖项与牛客头像 | [桌面滚榜与颁奖](desktop.md) |
| 离线演练和数据来源 | [样例选用指南](../samples/README.md) |

## 模块索引

| 模块 | 入口与职责 |
| --- | --- |
| 网页服务 | [`live-board/server.mjs`](../live-board/server.mjs) 启动 HTTP 和 SSE。[控制状态](../live-board/control.mjs) 管理候选比赛与在播画面。 |
| 直播数据 | [`sources.mjs`](../live-board/sources.mjs) 读文件、HTTP 流和演练数据。[牛客适配](../live-board/nowcoder.mjs) 读取公开赛时榜，[Event Feed 处理](../live-board/feed.mjs) 管理事件、计分与封榜。 |
| 网页揭榜 | [`reveal.mjs`](../live-board/reveal.mjs) 管理播放计划和进度。[本机比赛工具](../live-board/operator.mjs) 处理文件、奖项和数据任务。[资源索引](../live-board/media.mjs) 提供校徽与颁奖照片。 |
| 浏览器界面 | [`live-board/public/`](../live-board/public/) 包含导播页、直播与揭榜投屏、主题样式。[窗口布局模块](../live-board/public/hud-windows.js) 管理固定槽位、显隐和聚焦。直播地址为 `/screen/hud`，揭榜地址为 `/screen/resolve`。 |
| Java 与原引擎 | [`src/org/icpc/tools/resolver/zh/`](../src/org/icpc/tools/resolver/zh/) 包含桌面启动器 `Launcher`、完赛检查 `EngineCheck`、网页桥接 `WebResolver` 和奖项工具 `WebAwards`。 |
| 上游适配 | [`patches/`](../patches/) 保存按固定顺序应用的上游补丁，[`translations/`](../translations/) 保存中文资源。 |
| 构建与发布 | [`build.py`](../build.py) 编译固定版本的上游引擎，[启动脚本](../scripts/) 随运行包分发。[发行打包脚本](../package_release.py) 生成版本附件和校验清单，[GitHub 构建工作流](../.github/workflows/resolver-v2-package.yml) 执行跨平台验收。 |
| 测试 | [`live-board/test/`](../live-board/test/) 覆盖数据读取、排名、封榜、回退、颁奖、媒体和原引擎集成。 |

仓库根目录的 `icpctools-upstream/` 存放本地上游源码，`build/` 存放构建缓存，`dist/` 存放构建产物。这三个目录由 Git 忽略。

## 构建与测试

按[源码构建步骤](../README.md#从源码构建)获取上游源码。

| 命令 | 产物 |
| --- | --- |
| `python3 build.py --unpacked` | `dist/ICPC-Resolver-ZH/` 可运行目录 |
| `python3 build.py` | 通用便携 ZIP |
| `python3 build.py --windows` | 通用便携 ZIP 和 Windows x64 离线 ZIP |
| `python3 build.py --mac-app` | 通用便携 ZIP、macOS 应用包和同目录的 `Start-Live-Board.command`，须在 macOS 构建 |
| `python3 build.py --source-archive <标签>` | 同一提交的便携 ZIP 和源码 ZIP。先检出指定标签并保持工作树干净。 |

`--output-dir` 可选择其他产物目录。Windows 离线包首次构建会下载并校验 Java 和字体，缓存于 `build/windows-deps/`。[Temurin 25.0.5.1+2](https://github.com/adoptium/temurin25-binaries/releases/tag/jdk-25.0.5.1%2B2) · [Noto Sans CJK SC 2.004](https://github.com/notofonts/noto-cjk/releases/tag/Sans2.004)

使用 Node.js 22+ 运行测试。

```sh
node --test live-board/test/*.test.mjs
```

构建可运行目录后，设置 `ICPC_TEST_RESOLVER_HOME` 可一并执行 Java 集成用例。

```sh
ICPC_TEST_RESOLVER_HOME=dist/ICPC-Resolver-ZH node --test live-board/test/*.test.mjs
```

在 Windows PowerShell 中，使用以下命令运行同一组测试。

```powershell
$env:ICPC_TEST_RESOLVER_HOME = "dist/ICPC-Resolver-ZH"
node --test live-board/test/reveal.test.mjs live-board/test/sources.test.mjs
```

在 Apple 芯片 Mac 上，使用待发行提交的干净工作树和空的构建目录生成各平台发行附件。运行包内的 `README.md` 来自 `README.runtime.md`，源码 ZIP 保留所选提交的根 `README.md`。

```sh
python3 build.py --windows --mac-app --for-release --output-dir build/release
python3 package_release.py v2-snapshot build/release dist/v2-snapshot
(cd dist/v2-snapshot && shasum -a 256 -c SHA256SUMS.txt)
```

面向 `codex/maint/v2` 的 Pull Request 和该分支的推送都会触发构建和测试。正式发布时，用 `chore(release): v2.x.y` 作为 Squash merge 的提交标题，并提交对应的 `docs/releases/v2.x.y.md`。合并后，工作流会在 macOS、Windows 和 Linux 验收全部成功时创建对应的 GitHub Release。详见[维护流程](../CONTRIBUTING.md#发布)。
