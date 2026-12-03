# ICPC 滚榜中文版 v2

用同一个项目完成竞赛直播、HTML 赛后揭榜和桌面颁奖。网页直播显示实时榜单、过题统计和提交队列。赛后揭榜与桌面版共用 ICPC Tools Resolver，逐题揭晓封榜提交并更新名次。

[下载 v2.0.0](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/releases/tag/v2.0.0) · [快速上手](#快速上手) · [项目结构](#项目结构) · [文档与样例](#文档与样例)

## 下载

| 运行包 | 适用环境 |
| --- | --- |
| [Windows x64 离线包](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/releases/download/v2.0.0/ICPC-Resolver-ZH-v2.0.0-windows-x64.zip) | 内置 Java 和中文字体。桌面版双击 `Start-Resolver.bat`。 |
| [macOS Apple 芯片包](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/releases/download/v2.0.0/ICPC-Resolver-ZH-v2.0.0-macos-arm64.zip) | 内置 Java。桌面版打开 `ICPC 滚榜.app`。 |
| [通用便携包](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/releases/download/v2.0.0/ICPC-Resolver-ZH-v2.0.0-portable.zip) | 桌面滚榜和网页揭榜需要 Java 17+。Windows 双击 `Start-Resolver.bat`，macOS 或桌面 Linux 运行 `./启动滚榜.command`。 |

网页功能需要 Node.js 22+。[源码包](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/releases/download/v2.0.0/ICPC-Resolver-ZH-v2.0.0-source.zip) · [SHA-256 校验清单](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/releases/download/v2.0.0/SHA256SUMS.txt) · [v1.0.4 桌面版](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/releases/tag/v1.0.4)

## 快速上手

### 网页直播

在包含 `live-board/` 的目录运行以下命令。macOS 应用包中该目录位于 `ICPC 滚榜.app/Contents/app/`。

```sh
node live-board/server.mjs
```

打开[本机导播台](http://127.0.0.1:4173/)，选择内置演练、牛客公开榜单、本机 NDJSON 或 HTTP Event Feed。连接成功后点「一键开播」，再打开[直播投屏](http://127.0.0.1:4173/screen/hud)。[直播数据与 OBS 指南](docs/live-board.md)

### HTML 赛后揭榜

在解压后的运行包中启动演练。源码目录先[构建 Resolver](#从源码构建)。

```sh
node live-board/server.mjs --reveal demo
```

在[导播台的网页揭榜区](http://127.0.0.1:4173/#web-resolver)控制播放，在[揭榜投屏](http://127.0.0.1:4173/screen/resolve)观看。正式揭榜支持完赛 Event Feed 或已解压比赛包。导播台可检查完赛数据、合并双榜、编辑奖项，并在播放中切换「只滚榜」和「完整颁奖」。[揭榜操作与比赛包配置](docs/resolver-integration.md)

### 桌面滚榜与颁奖

按上表启动桌面版。点「载入示例」，检查比赛数据后，选择显示屏和投屏风格，再点「开始滚榜」。[桌面操作、快捷键与奖项设置](docs/desktop.md)

## 从源码构建

需要 Git、Python 3 和 JDK 17+。上游引擎锁定为 ICPC Tools `v2.7.1470`，构建脚本会核对上游提交。

```sh
git clone --branch codex/resolver-v2.0.0 https://github.com/Echo-Fan-Mor/icpc-resolver-zh.git
cd icpc-resolver-zh
git clone --branch v2.7.1470 --depth 1 https://github.com/icpctools/icpctools.git icpctools-upstream
python3 build.py --unpacked
node live-board/server.mjs --reveal demo
```

`--unpacked` 生成可直接使用的 `dist/ICPC-Resolver-ZH/`。[构建参数与测试入口](docs/README.md#构建与测试)

## 项目结构

| 路径 | 职责 |
| --- | --- |
| [`live-board/`](live-board/) | Node 服务、数据接入、网页导播台与投屏，以及回归测试 |
| [`src/`](src/) | Java 桌面启动器、完赛检查、网页揭榜桥接和数据工具 |
| [`patches/`](patches/) · [`translations/`](translations/) | 上游 Resolver 补丁和汉化资源 |
| [`scripts/`](scripts/) · [`build.py`](build.py) | 各平台启动脚本和构建打包入口 |
| [`docs/`](docs/) · [`samples/`](samples/) | 使用与维护文档、演练数据和校徽素材 |

## 文档与样例

- [文档索引与模块说明](docs/README.md)
- [样例选用指南](samples/README.md)，涵盖校徽演练、罚时赛、得分赛和正式／打星双榜
- [问题反馈](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/issues)，请附版本、运行平台、复现步骤和相关日志

## 来源与许可证

本项目基于 ICPC Tools Resolver `v2.7.1470`，使用 ICPC Software License，采用 **vibe coding** 方式开发。[上游项目](https://github.com/icpctools/icpctools/tree/v2.7.1470/Resolver) · [许可证](LICENSE)
