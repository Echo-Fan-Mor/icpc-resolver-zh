# ICPC 竞赛导播台 v2

在浏览器中连接比赛、核对数据并控制投屏。赛中直播展示实时榜单、过题统计和提交队列。赛后由同一个导播台逐题揭晓封榜提交、更新名次并播放颁奖。网页揭榜与配套桌面版共用 ICPC Tools Resolver 引擎。

`codex/maint/v2` 保存 v2 的导播台、网页揭榜和配套桌面引擎源码。当前正式发行是 `v2.0.3`，下面的下载链接和发行说明对应这个标签。源码构建示例使用当前维护分支。

[下载 v2.0.3](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/releases/tag/v2.0.3) · [版本说明](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/blob/v2.0.3/docs/releases/v2.0.3.md) · [快速上手](#快速上手) · [从源码构建](#从源码构建) · [运行包说明](README.runtime.md)

v2.0.3 支持在导播台连接牛客比赛后查看逐条提交权限。榜单已有活动、公开列表暂无有效记录时，投屏保留待评测汇总。

## 快速上手

安装 **Node.js 22+**，用 `node --version` 确认安装成功，再完整解压运行包。直播使用 Node.js 和浏览器。使用通用便携包或源码运行网页揭榜时，还需要 **Java 17+**。Windows x64 和 macOS Apple 芯片包已内置 Java。

| 运行包 | 导播台启动方式 |
| --- | --- |
| [Windows x64](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/releases/download/v2.0.3/ICPC-Resolver-ZH-v2.0.3-windows-x64.zip) | 双击 `Start-Live-Board.bat`。 |
| [macOS Apple 芯片](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/releases/download/v2.0.3/ICPC-Resolver-ZH-v2.0.3-macos-arm64.zip) | 双击 `Start-Live-Board.command`，并将它与 `ICPC 滚榜.app` 放在同一目录。 |
| [通用便携包](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/releases/download/v2.0.3/ICPC-Resolver-ZH-v2.0.3-portable.zip) | 适用于 Linux、Intel Mac 等环境。Windows 双击 `Start-Live-Board.bat`，macOS 双击 `Start-Live-Board.command`，Linux 在解压目录运行 `sh Start-Live-Board.command`。 |

默认启动后会开播内置演练。在[本机导播台](http://127.0.0.1:4173/)点击「打开当前画面」，即可核对榜单、过题统计和提交队列。使用期间保留启动窗口，在该窗口按 `Ctrl+C` 可停止服务及比赛同步。

也可以在源码目录或通用便携包目录用命令打开导播台。

```sh
node live-board/server.mjs --open
```

[完整源码包](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/releases/download/v2.0.3/ICPC-Resolver-ZH-v2.0.3-source.zip) · [SHA-256 校验清单](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/releases/download/v2.0.3/SHA256SUMS.txt) · [三校白底校徽](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/releases/download/v2.0.3/school-logos-white.zip) · [桌面版使用指南](docs/desktop.md)

## 赛中直播

1. 在导播台选择牛客公开赛时榜单、本机 NDJSON、赛事方提供的 HTTP Event Feed 或内置演练，点「一键连接」。牛客重现赛请填写重现赛自己的 ID，可在开赛前预连接。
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

直播页可拖动标题栏，在三个固定槽位间交换窗口。松手前会高亮目标槽位。「聚焦」让单个窗口占满投屏工作区，「退出聚焦」或 `Esc` 会恢复分屏。也可按 `F` 聚焦当前选中的窗口。`1`、`2`、`3` 在分屏时分别开关过题统计、提交队列和实时榜单，在聚焦时用于切换窗口。 [投屏布局与快捷键](docs/live-board.md#投屏窗口与比赛进度)

同机 OBS 使用「浏览器」来源，画布尺寸可先设为 `1920×1080`。赛中可从导播台复制[直播净画面](http://127.0.0.1:4173/screen/hud?clean=1)地址，赛后使用[揭榜净画面](http://127.0.0.1:4173/screen/resolve?clean=1)。同网设备只读投屏可在启动时加 `--lan-viewers`，再用导播电脑的局域网地址访问投屏页。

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

可以直接用 Node.js 从 v2 维护分支启动导播台。需要复现正式发行时，将 `--branch` 的值改为 `v2.0.3`，并使用该标签的文档。

```sh
git clone --branch codex/maint/v2 --depth 1 https://github.com/Echo-Fan-Mor/icpc-resolver-zh.git
cd icpc-resolver-zh
node live-board/server.mjs --open
```

构建网页揭榜和桌面引擎需要 Git、Python 3、`tar` 和 JDK 17+。在源码目录执行以下命令，也适用于从 ZIP 解压获得的源码。项目锁定上游 ICPC Tools Resolver `v2.7.1470`。

```sh
git clone --branch v2.7.1470 --depth 1 https://github.com/icpctools/icpctools.git icpctools-upstream
python3 build.py --unpacked
node live-board/server.mjs --reveal demo --open
```

引擎默认输出到 `dist/ICPC-Resolver-ZH/`。启动时可用 `--resolver-home` 指定其他引擎目录。

```sh
ICPC_TEST_RESOLVER_HOME=dist/ICPC-Resolver-ZH node --test live-board/test/*.test.mjs
```

[构建参数、打包流程与 PowerShell 测试命令](docs/README.md#构建与测试) · [v2 维护分支](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/tree/codex/maint/v2) · [参与维护](CONTRIBUTING.md)

## 项目结构

| 目录 | 职责 |
| --- | --- |
| `live-board/` | 导播服务、牛客与 Event Feed 接入、直播和揭榜页面、测试 |
| `src/` | Java 桌面启动器、网页引擎桥接、完赛检查和奖项工具 |
| `patches/`、`translations/` | 上游 Resolver 补丁和中文资源 |
| `scripts/`、`build.py`、`package_release.py` | 跨平台启动入口、编译和发行打包 |
| `docs/`、`samples/` | 使用及构建文档、离线数据和校徽素材 |
| `README.runtime.md` | 运行包解压后的使用说明，由构建脚本复制为包内 `README.md` |
| `build/`、`dist/` | 本地构建缓存与产物 |

[文档与模块索引](docs/README.md) · [样例选用指南](samples/README.md) · [问题反馈](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/issues)

## 常见问题

| 现象 | 处理方式 |
| --- | --- |
| 浏览器未自动打开 | 手动访问启动窗口打印的地址。Linux 桌面需要 `xdg-open` 才能自动打开浏览器。 |
| 端口 4173 已被占用 | 已经启动导播台时可直接访问原地址。也可用 `node live-board/server.mjs --open --port 4180` 改用其他端口。 |
| 牛客显示「等待开赛」 | 保持服务运行，榜单开放后会自动同步。显示「已连接」后即可开播。 |
| 直播正常，网页揭榜提示找不到引擎 | 优先从完整运行包启动。使用源码时先执行 `python3 build.py --unpacked`，或用 `--resolver-home` 指定包含 `launcher.jar` 和 `lib/` 的目录。 |

## 来源与许可证

本项目基于 ICPC Tools Resolver，使用 ICPC Software License。[上游项目](https://github.com/icpctools/icpctools/tree/v2.7.1470/Resolver) · [许可证](LICENSE)
