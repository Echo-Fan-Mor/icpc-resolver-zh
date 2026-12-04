# ICPC 竞赛导播台

面向 ICPC 程序设计竞赛的中文导播工具。赛前连接比赛，赛中投屏实时榜单、过题统计和提交队列，赛后逐题揭晓封榜成绩并播放颁奖。

[下载 v2.0.2 聚焦版](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/releases/tag/v2.0.2) · [版本说明](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/blob/v2.0.2/docs/releases/v2.0.2.md) · [快速上手](#快速上手) · [导播与投屏](#导播与投屏) · [源码与文档](#源码与文档)

## 快速上手

安装 **Node.js 22+**，下载并完整解压运行包。网页揭榜和桌面版使用 **Java 17+**，Windows x64 和 macOS Apple 芯片包已内置 Java。

| 平台 | 运行包 | 导播台入口 |
| --- | --- | --- |
| Windows x64 | [Windows 运行包](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/releases/download/v2.0.2/ICPC-Resolver-ZH-v2.0.2-windows-x64.zip) | 双击 `Start-Live-Board.bat` |
| macOS Apple 芯片 | [macOS 运行包](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/releases/download/v2.0.2/ICPC-Resolver-ZH-v2.0.2-macos-arm64.zip) | 双击与 `ICPC 滚榜.app` 同目录的 `Start-Live-Board.command` |
| Linux、Intel Mac 等 | [通用便携包](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/releases/download/v2.0.2/ICPC-Resolver-ZH-v2.0.2-portable.zip) | Linux 在解压目录运行 `sh Start-Live-Board.command`。macOS 双击同名入口，Windows 可运行 `Start-Live-Board.bat`。 |

启动后，导播台会加载内置演练。点击「打开当前画面」即可预览实时榜单、过题统计和提交队列。使用期间请保留启动窗口，按 `Ctrl+C` 停止服务。 [本机导播台](http://127.0.0.1:4173/) · [直播演练画面](http://127.0.0.1:4173/screen/hud)

## 导播与投屏

1. **赛前连接**。选择牛客公开赛时榜单、本机 NDJSON、赛事方提供的 HTTP Event Feed 或内置演练。牛客重现赛使用该场自己的 ID。开赛前可预连接，等榜单开放后自动同步。
2. **赛中开播**。核对比赛标题、队伍和题目数量后，点击「一键开播」。逐条提交可用时，队列保留最近 30 条，并在原记录上更新判决。准备下一场比赛时，当前投屏继续更新。
3. **调整画面**。拖动标题栏可在三个固定槽位间交换窗口，落点会高亮提示。点击「聚焦」可让单窗占满投屏工作区，按 `Esc` 恢复原布局。`1`、`2`、`3` 在分屏时开关过题统计、提交队列、实时榜单，在聚焦时切换窗口。
4. **赛后揭榜**。载入已完赛且判题齐全的 Event Feed 或已解压的 Contest Package，选择「准备网页揭榜」。可逐题推进、回退、自动播放，并选择「只滚榜」或「完整颁奖」。

同机 OBS 添加「浏览器」来源，分别使用赛中与赛后净画面地址。 [直播净画面](http://127.0.0.1:4173/screen/hud?clean=1) · [揭榜净画面](http://127.0.0.1:4173/screen/resolve?clean=1)

[直播接入、快捷键与 OBS 设置](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/blob/v2.0.2/docs/live-board.md) · [赛后揭榜、校徽与颁奖](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/blob/v2.0.2/docs/resolver-integration.md)

## 源码与文档

安装 Node.js 22+ 后，可直接用 v2.0.2 源码启动内置直播演练。

```sh
git clone --branch v2.0.2 --depth 1 https://github.com/Echo-Fan-Mor/icpc-resolver-zh.git
cd icpc-resolver-zh
node live-board/server.mjs --open
```

[完整使用手册](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/blob/v2.0.2/README.md) · [项目结构与构建测试](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/blob/v2.0.2/docs/README.md) · [离线演练样例](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/blob/v2.0.2/samples/README.md) · [v2 维护分支](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/tree/codex/maint/v2) · [参与维护](CONTRIBUTING.md)

[源码 ZIP](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/releases/download/v2.0.2/ICPC-Resolver-ZH-v2.0.2-source.zip) · [SHA-256 校验清单](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/releases/download/v2.0.2/SHA256SUMS.txt) · [三校白底校徽](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/releases/download/v2.0.2/school-logos-white.zip)

## 桌面版 v1

默认分支 `main` 保存 v1 系列桌面版源码。v1.0.4 提供独立的赛后滚榜、投屏和颁奖工具。 [v1.0.4 下载](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/releases/tag/v1.0.4) · [v1.0.4 安装与操作](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/blob/v1.0.4/README.md)

本项目基于 ICPC Tools Resolver，按 ICPC Software License 分发。 [上游 Resolver](https://github.com/icpctools/icpctools/tree/v2.7.1470/Resolver) · [许可证](LICENSE) · [问题反馈](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/issues)
