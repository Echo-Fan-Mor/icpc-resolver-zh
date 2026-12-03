# ICPC 竞赛导播台 v2

从浏览器连接比赛、核对数据并切换投屏。赛中实时画面显示榜单、过题统计和提交队列。比赛结束后，可以在同一个导播台逐题揭晓封榜提交并播放颁奖。

[下载 v2.0.0](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/releases/tag/v2.0.0) · [快速上手](#快速上手) · [投屏与 OBS](#投屏与-obs) · [赛后揭榜](#赛后揭榜)

## 快速上手

安装 Node.js 22+，下载并解压运行包。进入包含 `live-board/` 的目录，然后在终端启动服务。

```sh
node live-board/server.mjs
```

macOS 应用包中的工作目录为 `ICPC 滚榜.app/Contents/app/`。打开[本机导播台](http://127.0.0.1:4173/)。首次启动会自动开播内置演练，可直接打开[直播画面](http://127.0.0.1:4173/screen/hud)查看效果。

如需换端口，在启动命令后加 `--port 4180`，打开地址时使用同一端口。在终端按 `Ctrl+C` 可关闭服务。

## 赛中直播

1. **连接比赛**。在导播台选择牛客公开赛时榜单、本机 NDJSON、HTTP Event Feed 或内置演练，填写数据源后点「一键连接」。
2. **核对画面**。在「连接结果」检查比赛名称、队伍和题目数量。可选择打星选手是否计入展示名次，牛客提供可用姓名时可开启实名显示。
3. **确认开播**。点「一键开播」后，直播投屏会切换到已确认的比赛。提前连接下一场时，当前在播画面继续更新。

[配置比赛数据源和直播显示](docs/live-board.md)

## 投屏与 OBS

| 页面 | 用途 |
| --- | --- |
| [导播台](http://127.0.0.1:4173/) | 连接比赛、检查数据、开播和控制揭榜 |
| [直播画面](http://127.0.0.1:4173/screen/hud) | 赛中的实时榜单、过题统计和提交队列 |
| [揭榜画面](http://127.0.0.1:4173/screen/resolve) | 赛后的逐题揭晓、名次动画和颁奖 |

同机 OBS 使用「浏览器」来源。赛中直播可在导播台「投屏画面」复制地址，也可直接使用[直播净画面](http://127.0.0.1:4173/screen/hud?clean=1)。赛后可使用[揭榜净画面](http://127.0.0.1:4173/screen/resolve?clean=1)。

## 赛后揭榜

1. 在「连接比赛」中选择「本机文件或比赛包」，打开判题完成的 Event Feed 或已解压比赛包，再点「准备网页揭榜」。正在直播的本机 Event Feed 完赛后，可点「从完赛快照准备揭榜」。
2. 在「网页揭榜」调整滚动速度、停留时间、投屏样式和颁奖模式，再点「应用播放设置」。播放中切换「只滚榜」和「完整颁奖」会保留已揭晓的成绩。
3. 打开揭榜画面，在导播台点「开始播放」，也可手动推进、回退或回到封榜。

可用「载入揭榜样例」离线演练。网页揭榜调用 ICPC Tools Resolver，导播台提供完赛检查、双榜合并和奖项编辑，揭榜投屏可展示校徽。[揭榜与颁奖操作指南](docs/resolver-integration.md)

## 下载与运行环境

| 运行包 | 导播台所需环境 |
| --- | --- |
| [Windows x64 离线包](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/releases/download/v2.0.0/ICPC-Resolver-ZH-v2.0.0-windows-x64.zip) | 需要 Node.js 22+，包内包含揭榜所需的 Java。 |
| [macOS Apple 芯片包](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/releases/download/v2.0.0/ICPC-Resolver-ZH-v2.0.0-macos-arm64.zip) | 需要 Node.js 22+，应用包内包含揭榜所需的 Java。 |
| [通用便携包](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/releases/download/v2.0.0/ICPC-Resolver-ZH-v2.0.0-portable.zip) | 需要 Node.js 22+，使用网页揭榜时还需 Java 17+。 |

[源码包](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/releases/download/v2.0.0/ICPC-Resolver-ZH-v2.0.0-source.zip) · [下载校验清单](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/releases/download/v2.0.0/SHA256SUMS.txt)

## 从源码构建

从仓库根目录运行 `node live-board/server.mjs` 即可启动直播导播台。准备网页揭榜时，需要 Git、Python 3 和 JDK 17+ 来构建锁定版本的 Resolver。

```sh
git clone --branch codex/resolver-v2.0.0 https://github.com/Echo-Fan-Mor/icpc-resolver-zh.git
cd icpc-resolver-zh
git clone --branch v2.7.1470 --depth 1 https://github.com/icpctools/icpctools.git icpctools-upstream
python3 build.py --unpacked
node live-board/server.mjs --reveal demo
```

[`build.py`](build.py) 将引擎输出到 `dist/ICPC-Resolver-ZH/`。[构建参数与测试入口](docs/README.md#构建与测试)

## 项目结构

- [`live-board/`](live-board/) 包含导播台、投屏页面、直播数据接入、揭榜播放和测试。
- [`src/`](src/) 包含与原 Resolver 连接的 Java 工具和桌面启动器。[上游补丁](patches/) · [中文资源](translations/)
- [文档与模块索引](docs/README.md) · [离线演练与校徽样例](samples/README.md) · [配套桌面滚榜手册](docs/desktop.md)

本项目基于 ICPC Tools Resolver `v2.7.1470`，使用 ICPC Software License，采用 **vibe coding** 方式开发。[上游项目](https://github.com/icpctools/icpctools/tree/v2.7.1470/Resolver) · [许可证](LICENSE) · [问题反馈](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/issues)
