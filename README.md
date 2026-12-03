# ICPC 竞赛导播台 v2

在浏览器中连接比赛、核对数据并控制投屏。赛中直播展示实时榜单、过题统计和提交队列。赛后由同一个导播台逐题揭晓封榜提交、更新名次并播放颁奖。网页揭榜与配套桌面版共用 ICPC Tools Resolver 引擎。

[下载 v2.0.1](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/releases/tag/v2.0.1) · [快速上手](#快速上手) · [赛中直播](#赛中直播) · [赛后揭榜](#赛后揭榜) · [项目结构](#项目结构)

## 快速上手

安装 **Node.js 22+**，确认终端可以运行 `node --version`，再完整解压运行包。直播可直接用 Node.js 和浏览器运行。网页揭榜及桌面版使用 Java 17+，Windows x64 和 macOS Apple 芯片包内置 Java。

| 运行包 | 导播台启动方式 |
| --- | --- |
| [Windows x64](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/releases/download/v2.0.1/ICPC-Resolver-ZH-v2.0.1-windows-x64.zip) | 双击 `Start-Live-Board.bat`。 |
| [macOS Apple 芯片](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/releases/download/v2.0.1/ICPC-Resolver-ZH-v2.0.1-macos-arm64.zip) | 双击 `Start-Live-Board.command`，并将它与 `ICPC 滚榜.app` 放在同一目录。 |
| [通用便携包](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/releases/download/v2.0.1/ICPC-Resolver-ZH-v2.0.1-portable.zip) | Windows 双击 `Start-Live-Board.bat`。macOS 双击 `Start-Live-Board.command`。Linux 在解压目录运行 `sh Start-Live-Board.command`，桌面环境通过 `xdg-open` 打开浏览器。 |

启动后访问[本机导播台](http://127.0.0.1:4173/)。浏览器未自动打开时，可手动访问终端显示的地址。默认会开播内置演练，打开[直播画面](http://127.0.0.1:4173/screen/hud)即可核对显示。保留启动窗口，按 `Ctrl+C` 停止服务。端口被占用时，可在命令或启动脚本后加 `--port 4180`，并使用终端打印的新地址。

在源码目录或通用便携包目录，也可直接运行：

```sh
node live-board/server.mjs --open
```

[完整源码包](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/releases/download/v2.0.1/ICPC-Resolver-ZH-v2.0.1-source.zip) · [SHA-256 校验清单](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/releases/download/v2.0.1/SHA256SUMS.txt) · [桌面版使用指南](docs/desktop.md)

## 赛中直播

1. 在导播台选择牛客公开赛时榜单、本机 NDJSON、赛事方提供的 HTTP Event Feed 或内置演练，点「一键连接」。牛客重现赛使用重现赛自己的 ID。提前连接时会显示「等待开赛」，榜单开放后自动同步。
2. 在「连接结果」核对比赛名、队伍和题目数量。按需设置实名显示或打星选手是否计入展示名次。
3. 点「一键开播」切换投屏。准备下一场比赛时，当前在播画面会继续更新。

牛客和直播 Event Feed 的实时榜单支持 ICPC 罚时赛制。逐条数据可用时，提交队列保留最近 30 条，判决在对应提交上更新。牛客限制查看逐条提交时，队列显示公开榜单提供的待评测汇总。

```sh
# 使用已完赛的牛客重现赛验证接入
node live-board/server.mjs --nowcoder 145259 --open

# 用仓库中的 NDJSON 样例离线核对榜单
node live-board/server.mjs --feed-file samples/event-feed.ndjson --open
```

[数据源配置与显示口径](docs/live-board.md) · [离线样例选用指南](samples/README.md)

## 投屏与 OBS

| 页面 | 用途 |
| --- | --- |
| [导播台](http://127.0.0.1:4173/) | 连接、开播、检查数据和控制揭榜 |
| [直播画面](http://127.0.0.1:4173/screen/hud) | 实时榜单、过题统计、提交队列和比赛进度 |
| [揭榜画面](http://127.0.0.1:4173/screen/resolve) | 逐题揭晓、名次动画和颁奖 |

直播页可拖动窗口标题栏，点击或聚焦窗口会置顶。`1`、`2`、`3` 分别开关过题统计、提交队列和实时榜单。同机 OBS 使用「浏览器」来源，可从导播台复制地址，或直接使用[直播净画面](http://127.0.0.1:4173/screen/hud?clean=1)和[揭榜净画面](http://127.0.0.1:4173/screen/resolve?clean=1)。同网设备只读投屏可在启动时加 `--lan-viewers`，再用导播电脑的局域网地址访问投屏页。

## 赛后揭榜

1. 在导播台选择「本机文件或比赛包」，载入已完赛且判题齐全的 Event Feed 或已解压的 Contest Package，再点「准备网页揭榜」。本机 Event Feed 正在开播时，也可在完赛后点「从完赛快照准备揭榜」。
2. 在「网页揭榜」选择「只滚榜」或「完整颁奖」，设置速度、停留时间和投屏样式，再点「应用播放设置」。
3. 打开揭榜画面，在导播台点「开始播放」。可逐步推进、回退或回到封榜。

离线演练可点「载入揭榜样例」，或在已包含引擎的运行包中执行：

```sh
node live-board/server.mjs --reveal samples/logo-demo --reveal-mode ceremony --open
```

[网页揭榜、校徽、双榜合并与奖项设置](docs/resolver-integration.md)

## 从源码构建

直播可直接用 Node.js 启动。构建网页揭榜和桌面引擎还需要 Git、Python 3、`tar` 和 JDK 17+。项目锁定上游 ICPC Tools Resolver `v2.7.1470`。

```sh
git clone --branch v2.0.1 --depth 1 https://github.com/Echo-Fan-Mor/icpc-resolver-zh.git
cd icpc-resolver-zh
git clone --branch v2.7.1470 --depth 1 https://github.com/icpctools/icpctools.git icpctools-upstream
python3 build.py --unpacked
node live-board/server.mjs --reveal demo --open
```

使用源码 ZIP 时，从获取上游源码的命令开始。引擎默认输出到 `dist/ICPC-Resolver-ZH/`，可以用 `--resolver-home` 指定其他引擎目录。

```sh
ICPC_TEST_RESOLVER_HOME=dist/ICPC-Resolver-ZH node --test live-board/test/*.test.mjs
```

[构建参数、打包流程与 PowerShell 测试命令](docs/README.md#构建与测试) · [v2 维护分支](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/tree/codex/resolver-v2.0.0)

## 项目结构

| 目录 | 职责 |
| --- | --- |
| `live-board/` | 导播服务、牛客与 Event Feed 接入、直播和揭榜页面、测试 |
| `src/` | Java 桌面启动器、网页引擎桥接、完赛检查和奖项工具 |
| `patches/`、`translations/` | 上游 Resolver 补丁和中文资源 |
| `scripts/`、`build.py`、`package_release.py` | 跨平台启动入口、编译和发行打包 |
| `docs/`、`samples/` | 使用及构建文档、离线数据和校徽素材 |
| `build/`、`dist/` | 本地构建缓存与产物 |

[文档与模块索引](docs/README.md) · [样例选用指南](samples/README.md) · [问题反馈](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/issues)

本项目基于 ICPC Tools Resolver，使用 ICPC Software License。[上游项目](https://github.com/icpctools/icpctools/tree/v2.7.1470/Resolver) · [许可证](LICENSE)
