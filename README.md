# ICPC 滚榜中文版与竞赛导播台

本仓库提供两套 ICPC 竞赛工具。v1 桌面版用于赛后揭榜、投屏和颁奖。v2 导播台在浏览器中连接比赛、控制赛中投屏，并使用同一个 Resolver 引擎进行赛后揭榜。

| 用途 | 对应源码 | 正式发行 |
| --- | --- | --- |
| 赛后桌面滚榜和颁奖 | 当前分支 `main` | [v1.0.4 桌面版](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/releases/tag/v1.0.4) |
| 赛中实时榜单、过题统计、提交队列和网页揭榜 | [`codex/maint/v2`](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/tree/codex/maint/v2) | [v2.0.2 投屏聚焦版](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/releases/tag/v2.0.2) |

## v2 导播台

v2 支持牛客公开赛时榜单、Event Feed 和内置演练。安装 Node.js 22+，完整解压 v2 运行包，Windows 打开 `Start-Live-Board.bat`，macOS 打开 `Start-Live-Board.command`，Linux 运行 `sh Start-Live-Board.command`。启动后在导播台点击「打开当前画面」即可预览内置演练。通用便携包运行网页揭榜时需要 Java 17+。

[首场比赛操作与 OBS 设置](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/blob/v2.0.2/README.md) · [v2 源码与构建测试](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/blob/codex/maint/v2/README.md) · [v2.0.2 版本说明](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/blob/v2.0.2/docs/releases/v2.0.2.md)

## 桌面版 v1

完整解压 v1.0.4 运行包。Windows 双击 `Start-Resolver.bat`，Apple 芯片 Mac 打开 `ICPC 滚榜.app`，使用通用便携包时可在 macOS 或桌面 Linux 运行 `sh 启动滚榜.command`。Windows x64 离线包与 Apple 芯片安装包已内置 Java，通用包需 Java 17+。

启动后点「载入示例」，再点「检查数据」和「开始滚榜」。正式比赛可导入已完赛的 Event Feed 或已解压的 Contest Package。工具支持经典或深浅外榜、奖牌和过题数底纹，以及「只滚榜」和完整颁奖。

[桌面版使用说明](README.runtime.md) · [校徽投屏演练](samples/logo-demo/)

### 构建当前分支

需要 Git、Python 3、`tar` 和 JDK 17+。从 `main` 构建 v1 桌面版。

```sh
git clone --branch main https://github.com/Echo-Fan-Mor/icpc-resolver-zh.git
cd icpc-resolver-zh
git clone --branch v2.7.1470 --depth 1 https://github.com/icpctools/icpctools.git icpctools-upstream
python3 build.py
```

产物默认在 `dist/`，通用包名中的 `2.7.1470` 是上游引擎版本。加 `--windows` 可另打包 Windows x64 离线版。加 `--mac-app` 可在 macOS 生成带 Java 的应用。需要同时生成与运行包配套的源码 ZIP 时，先检出目标 v1 标签，再在干净的工作树运行 `python3 build.py --source-archive <标签>`。运行包内的 `README.md` 取自 [`README.runtime.md`](README.runtime.md)。

| 目录 | 职责 |
| --- | --- |
| `src/` | Java 桌面启动器、完赛检查、双榜合并与牛客头像工具 |
| `patches/`、`translations/` | 固定版本 Resolver 的补丁与中文资源 |
| `scripts/`、`samples/` | 启动脚本与离线演练数据，随运行包分发 |

[参与维护](CONTRIBUTING.md) · [上游 Resolver](https://github.com/icpctools/icpctools/tree/v2.7.1470/Resolver) · [许可证](LICENSE) · [问题反馈](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/issues)
