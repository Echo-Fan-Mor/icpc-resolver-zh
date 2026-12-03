# ICPC 滚榜中文版

用于竞赛直播、HTML 揭榜和桌面颁奖。导入已完赛的比赛数据，即可逐队揭晓封榜后的提交并更新名次。

[v2.0.0 构建包](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/actions?query=branch%3Acodex%2Fresolver-v2.0.0) · [快速上手](#快速上手) · [从源码构建](#从源码构建)

## 竞赛直播台

仓库的 `live-board/` 提供导播控制台和浏览器投屏，同屏显示过题统计、提交队列和实时榜单。安装 Node.js 22 或更高版本后，从仓库根目录启动服务。

```sh
node live-board/server.mjs
```

打开[本机导播控制台](http://127.0.0.1:4173/)，选择数据源、填写比赛 ID 或链接，点「一键连接」和「一键开播」。牛客比赛标题自动取自赛事页面。也可直接查看[本机直播画面](http://127.0.0.1:4173/screen/hud)。[数据源配置、OBS 集成与实施文档](docs/live-board.md)

## HTML 赛后揭榜

网页揭榜与桌面版共用原 Resolver 引擎。按[从源码构建](#从源码构建)获取所需的上游源码后，构建并启动演练。

```sh
python3 build.py --unpacked
node live-board/server.mjs --reveal demo
```

打开[导播台的网页揭榜区](http://127.0.0.1:4173/#web-resolver)和[揭榜投屏](http://127.0.0.1:4173/screen/resolve)。导播台提供完赛检查、双榜合并、牛客头像和奖项设置。选择「完整颁奖」和「载入校徽演练包」可检查奖牌、校徽、颁奖页与回退。[操作流程、配置与移动端投屏](docs/resolver-integration.md)

## 主要功能

- **中文投屏与颁奖**支持浅色外榜、深色外榜和经典榜单，以及跳过颁奖页和队伍照片的「只滚榜」模式。
- **奖牌与过题数分区**可以同时显示在名次列和队名列，并随揭榜实时更新。
- **牛客双榜与头像**支持合并正式榜与打星榜，按需下载公开头像。打星选手参与揭榜，奖项名额按正式队伍计算。

## 快速上手

在 v2.0.0 分支的 [GitHub Actions 构建记录](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/actions?query=branch%3Acodex%2Fresolver-v2.0.0) 中打开成功运行，下载 `ICPC-Resolver-ZH-v2.0.0` 产物。产物含通用便携包、macOS arm64 包、Windows x64 离线包、源码包和 `SHA256SUMS.txt`。解压所需运行包后按下表启动。

| 运行包 | 启动方式 | 运行环境 |
| --- | --- | --- |
| Windows x64 离线包（`*-windows-x64.zip`） | 双击 `Start-Resolver.bat` | 内置 Temurin Java 和 Noto Sans CJK SC 中文字体 |
| macOS Apple 芯片包（`*-macos-arm64.zip`） | 解压后打开 `ICPC 滚榜.app` | Apple 芯片，内置 Java |
| 通用便携包（`ICPC-Resolver-ZH-2.7.1470.zip`） | Windows 双击 `Start-Resolver.bat`。macOS 或桌面 Linux 运行 `./启动滚榜.command` | Java 17 或更高版本 |

1. 点 **载入示例**，使用内置的中文演练赛。正式使用时，点 **选择…** 打开已完赛的 Event Feed（`.ndjson`、`.json`、`.xml`）或已解压的 Contest Package 目录。
2. 点 **检查数据**，确认比赛已结束且所有提交已判完。
3. 在 **投屏设置** 中选择显示屏、投屏风格、榜单底纹和颁奖展示，再点 **开始滚榜**。

Windows 使用独立投影屏时，可先按 `Win+P` 选择「扩展」，再点 **刷新屏幕**，选中投影对应的显示屏。

### 投屏快捷键

| 按键 | 操作 |
| --- | --- |
| 空格或 `F` | 推进到下一步 |
| `B` | 回退一步 |
| `0` | 从头开始 |
| `+` / `-` | 加快或减慢播放 |
| `Ctrl+Q` | 关闭投屏窗口 |

## 使用指南

### 投屏与底纹

- **外榜（浅色）**和**外榜（深色）**按题目分列，标示首解、通过、未通过和待揭晓。
- **经典**在表头固定显示题号，解题数和罚时（得分赛显示总分）列在提交格左侧。

| 榜单底纹 | 投屏效果 |
| --- | --- |
| 奖牌分区 | 名次数字按当前金、银、铜牌席位着色。名额取自比赛奖项或由 Resolver 自动生成。 |
| 过题数分区 | 队名按当前通过题数着色。同过题数的队伍同色，揭晓和回退时都会更新。 |
| 奖牌＋过题数 | 同时显示名次列的奖牌色和队名列的过题数色。 |
| 关闭 | 关闭两种底纹。 |

**颁奖展示**独立于榜单底纹。「完整颁奖」按比赛奖项设置播放。「只滚榜」直接进入榜单，保留揭题和当前队伍高亮，跳过颁奖页、获奖名单和队伍照片。

### 设置奖项

点 **设置奖项** 编辑金、银、铜牌及名次奖、分组奖。奖项数量可直接输入。金、银、铜牌任一类可填 `0`，合计最多为可获奖队伍数。分组奖的上限按所选分组计算。

编辑后另存 Event Feed，再在启动器选择另存的文件。使用 Contest Package 时，可将 `awards.json` 保存到原比赛包目录并继续选用该目录，以保留校徽和队伍照片。赛事名、队名及自定义奖项文案按源数据展示。

### 合并正式榜与打星榜

点 **合并双榜…**，依次选择同一场比赛的正式榜和打星榜 `.ndjson` 文件，再保存结果。合并结果会自动选中，可直接检查、设置奖项或滚榜。

两个文件都要包含题目、队伍、提交、最终判题和结束状态。开赛时间、赛制、罚时和封榜设置须一致。合并保留正式榜的现有奖项，并用 `unofficial: true` 标记打星选手。投屏上的打星选手按成绩混排，名次列显示 `★`。

### 获取牛客公开头像

选中牛客 Event Feed 或比赛包目录，点 **牛客头像**，按数据来源选择 UID。

- 个人赛可直接使用队伍 ID，前提是该 ID 就是牛客 UID。
- 队伍赛可导入 UTF-8 TSV 对照表。每行填写队伍 ID 和要展示的牛客 UID，用制表符分开。表头可写成 `team_id` 和 `nowcoder_uid`。

下载需要联网，可随时停止和重试。从 Event Feed 开始时，工具会在指定位置创建比赛包并自动选中。选中已有比赛包时会补齐缺失照片。头像存为 `teams/<队伍ID>/photo.png`，在支持照片的颁奖页上可离线显示。[牛客 UID 说明](https://www.nowcoder.com/problem/tracker) · [Resolver 颁奖展示说明](https://github.com/icpctools/icpctools/blob/v2.7.1470/Resolver/README.md)

## 演练数据

| 数据 | 适用场景 |
| --- | --- |
| [校徽投屏演练赛](samples/logo-demo/) | 4 所虚构学校。点「载入示例」即可打开，可检查经典和深浅外榜的校徽显示。 |
| [中文演练赛](samples/event-feed.ndjson) | 4 支队伍的单文件样例，可用「选择…」打开。 |
| [牛客小白月赛 132](samples/nowcoder-134527.ndjson) | 12 名选手、89 条计榜提交，适合演练牛客单榜。 |
| [雏鸟杯合并榜](samples/nowcoder-141369-dual.ndjson) | 82 名正式选手、88 名打星选手，适合演练 IOI 得分赛与打星混排。 |
| [雏鸟杯正式榜](samples/nowcoder-141369-formal.ndjson) 与 [打星榜](samples/nowcoder-141369-star.ndjson) | 配对使用，演练「合并双榜」。 |

比赛包的校徽放在 `organizations/<学校 ID>/logo.png`。[三校白底校徽素材](samples/school-logos-white.zip)随样例提供，校徽用于标识对应院校。也可同时提供 `logo.light.png` 和 `logo.dark.png`，分别用于浅色和深色底。选择整个比赛包目录，或直接选择包内的 `event-feed.ndjson`，均可加载本地校徽。

<details>
<summary>牛客样例的数据来源与计分口径</summary>

两个牛客样例均由公开榜单和提交数据转成 ICPC Event Feed，选手昵称和记录 ID 已替换为演练编号，封榜时间设为最后 60 分钟。

- 小白月赛 132 按牛客导出说明排除了 1 条编译错误。评测开始与结束时间采用提交时间，奖项字段留空。牛客公开榜单按秒累计罚时，Resolver 按题取整到分钟，示例中同为 167 分钟的第 6、7 名按最后解题时间互换。[比赛原榜](https://ac.nowcoder.com/acm/contest/134527) · [牛客导出说明](https://www.nowcoder.com/discuss/883755054304354304)
- 雏鸟杯双榜包含 15 题和 2,444 条公开赛时提交。演练按 Resolver 的计分与同分排序方式揭晓，由工具生成奖项。[比赛原榜](https://ac.nowcoder.com/acm/contest/141369)

</details>

## 从源码构建

需要 Git、Python 3 和 JDK 17 或更高版本。引擎固定在 ICPC Tools `v2.7.1470`，对应提交 `202a278e61b850e0a9305c578e169efd62baf55b`。

```sh
git clone --branch codex/resolver-v2.0.0 https://github.com/Echo-Fan-Mor/icpc-resolver-zh.git
cd icpc-resolver-zh
git clone --branch v2.7.1470 --depth 1 https://github.com/icpctools/icpctools.git icpctools-upstream
python3 build.py
```

如果使用发布页提供的源码包，在解压目录执行最后两条命令。产物生成在 `dist/`，编译使用上游仓库随附的依赖。

| 命令 | 产物 |
| --- | --- |
| `python3 build.py` | 通用便携 ZIP |
| `python3 build.py --windows` | 另生成 Windows x64 离线 ZIP，可在 macOS、Linux 或 Windows 上构建 |
| `python3 build.py --mac-app` | 在 macOS 上另生成自带 Java、可直接打开的 `ICPC 滚榜.app` |
| `python3 build.py --source-archive TAG` | 另生成源码 ZIP。将 `TAG` 换成要打包的本地 Git 标签。 |

本地构建文件名中的 `2.7.1470` 是上游引擎版本。GitHub Actions 产物使用项目版本 `v2.0.0`，由该分支的提交生成。本地验证可用 `python3 build.py --output-dir dist/local`，并按需加上 `--windows` 或 `--mac-app`。

首次构建 Windows 离线包时，构建脚本会下载并校验 Java 和字体，缓存到 `build/windows-deps/`。两者的许可证均随包分发。[Temurin 25.0.5.1+2](https://github.com/adoptium/temurin25-binaries/releases/tag/jdk-25.0.5.1%2B2) · [Noto Sans CJK SC 2.004](https://github.com/notofonts/noto-cjk/releases/tag/Sans2.004)

### 仓库目录

| 路径 | 内容 |
| --- | --- |
| `src/` | 中文启动器、数据检查、双榜合并和牛客头像下载 |
| `patches/`、`translations/` | 上游 Resolver 补丁和中文资源 |
| `scripts/`、`samples/` | 启动脚本和演练数据，随运行包分发 |
| `icpctools-upstream/`、`build/`、`dist/` | 本地上游源码、构建缓存和打包产物，由 Git 忽略 |

## 问题反馈

可在启动器点 **打开日志** 查看最近一次操作。反馈问题时，请附上系统版本、运行包版本、复现步骤及相关日志片段。[GitHub Issues](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/issues)

## 来源与许可证

本工具基于 ICPC Tools 的 Resolver `v2.7.1470`，使用 ICPC Software License。本项目采用 **vibe coding** 方式开发，源码与许可证随项目发布。[上游 Resolver](https://github.com/icpctools/icpctools/tree/v2.7.1470/Resolver) · [许可证](LICENSE)
