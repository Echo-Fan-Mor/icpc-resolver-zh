# ICPC 滚榜中文版

中文桌面启动器，以 ICPC Resolver `v2.7.1470` 为计分、揭榜和颁奖引擎。

本项目采用 **vibe coding** 方式开发。

## 下载

在 [GitHub Releases](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/releases/latest) 下载 Windows x64 离线包或通用便携包。Windows 离线包内置 Java 和中文字体，解压后运行 `Start-Resolver.bat`。

## 现场使用

1. Windows 请完整解压 `ICPC-Resolver-ZH-2.7.1470-windows-x64.zip`，在解压后的目录双击 `Start-Resolver.bat`。该版本内置 Temurin Java 和 Noto Sans CJK SC 中文字体。通用便携版需要 Java 17 或更高版本，Windows 双击 `Start-Resolver.bat`，macOS 或桌面 Linux 运行 `./启动滚榜.command`。在 macOS 上自行构建的 `ICPC 滚榜.app` 可双击打开。
2. 选择已经判题结束的 Event Feed（`.ndjson`、`.json` 或 `.xml`）或已解压的 Contest Package 目录。首次演练可点「载入示例」。
3. 点「检查数据」确认比赛已完结。奖项可在「设置奖项」中编辑并另存，再在启动器选择另存后的文件。如需保留比赛包的校徽和照片，可将 `awards.json` 保存到原比赛包目录并继续选择该目录。
4. 在「投屏设置」选择屏幕、风格、榜单底纹和颁奖展示，再点「开始滚榜」。投屏窗口中用空格或 `F` 推进，`B` 回退，`0` 重开，`+` / `-` 调速，`Ctrl+Q` 退出。

「外榜（浅色）」把各题放在独立列，分别标示首解、通过、未通过和待揭晓。也可切回「经典」。

- 「奖牌分区」给名次数字加上金、银、铜牌席位底纹。奖项名额来自有效比赛数据或 Resolver 自动生成的奖项，底纹随当前排名移动。
- 「过题数分区」给队名加上底纹。当前通过题数相同的队伍使用同一底色，揭晓和回退时实时更新。
- 「奖牌＋过题数」同时显示名次列的奖牌底纹和队名列的过题数底纹。
- 「关闭」关闭两种底纹。

「颁奖展示」独立于「榜单底纹」。所有底纹选项都可搭配「只滚榜」。该模式直接进入榜单，揭晓时仍高亮当前队伍和题目，并跳过颁奖页、获奖名单和队伍照片。选择「完整颁奖」可按比赛的奖项设置展示颁奖环节。

在奖项设置中可直接输入金、银、铜牌的数量，任一类可填 `0`。三类合计上限为当前可获奖队伍数。名次奖和分组奖也支持直接输入，分组展示的上限由所选分组决定。

启动器支持本地文件，英文赛事名、队名及导入的自定义奖项文案按原数据显示。可通过「打开日志」查看最近一次操作的详细记录。

Windows 使用独立投影屏幕时，按 `Win+P` 选择「扩展」，连接后在启动器点「刷新屏幕」，再选择投影对应的分辨率。使用随包示例可先核对开场、榜单及奖项界面。

## 正式榜与打星榜同屏滚榜

在启动器点「合并双榜…」，依次选择同一场比赛的正式榜和打星榜 `.ndjson` Event Feed，再保存合并结果。结果会自动选中，可以直接检查数据、设置奖项或开始滚榜。两个输入都须包含题目、队伍、提交、最终判题和结束状态，开赛时间、赛制、罚时和封榜设置须一致。

打星选手按成绩混排并参与揭晓，左侧显示 `★`。正式选手的名次与奖牌底纹按正式队伍计算，自动奖项和奖项设置只使用正式队伍。合并保留正式榜的现有奖项。合并后的队伍使用 `unofficial: true` 标记打星身份。

## 获取牛客公开头像

选中牛客导出的 Event Feed 文件或比赛包目录，点「牛客头像」。个人赛可直接使用与牛客 UID 相同的队伍 ID。队伍赛可导入 UTF-8 TSV 对照表，每行依次填写比赛数据中的队伍 ID 和要展示的牛客个人 UID，用一个制表符分隔。表头可写成 `team_id` 和 `nowcoder_uid`。批量下载需要联网，可随时停止并重新运行。

从文件开始时，工具会在所选位置创建头像比赛包并自动选中它。已有的比赛包可直接补齐头像，已有队伍照片会保留。头像保存为 `teams/<队伍ID>/photo.png`，选择支持照片的颁奖展示方式即可离线展示。随包牛客演练数据使用演练编号，可继续直接滚榜。[牛客 UID 说明](https://www.nowcoder.com/problem/tracker) · [Resolver 颁奖展示说明](https://github.com/icpctools/icpctools/blob/v2.7.1470/Resolver/README.md)

## 随包演练数据

- `samples/event-feed.ndjson` 是 4 支队伍的中文演练赛。启动器的「载入示例」会选中它。
- `samples/nowcoder-134527.ndjson` 来自牛客小白月赛 132 的公开赛时榜单和提交列表。用「选择…」打开。样本包含前 12 名的 89 条计榜提交，沿用牛客导出说明排除了 1 条编译错误。选手昵称和源记录 ID 已替换为演练编号。演练设为最后 60 分钟封榜，评测开始与结束时间采用提交时间，奖项字段留空。此文件由公开数据转成 ICPC Event Feed。[牛客比赛](https://ac.nowcoder.com/acm/contest/134527) · [牛客导出说明](https://www.nowcoder.com/discuss/883755054304354304)
- `samples/nowcoder-141369-formal.ndjson` 和 `samples/nowcoder-141369-star.ndjson` 是南昌大学第三届雏鸟杯的两个公开分榜。可用「合并双榜…」演练，也可直接打开 `samples/nowcoder-141369-dual.ndjson`。这是 IOI 得分赛样例，包含 82 名正式选手、88 名打星选手、15 题和 2,444 条公开赛时提交。样例已替换昵称和源记录 ID，并加入最后 60 分钟的演练封榜。成绩取自公开提交，揭晓使用 Resolver 的计分与同分排序方式。奖项由工具在演练时生成。[牛客比赛](https://ac.nowcoder.com/acm/contest/141369)

牛客公开榜单按秒累计罚时。Resolver 按题取整到分钟，两位选手在样例中同为 167 分钟，按最后解题时间排序后，第 6、7 名互换。样例保留了公开提交时间。

## 从源码构建

需要 Git、Python 3、JDK 17 或更高版本。完整源码随 GitHub 仓库和 Release 中的 `ICPC-Resolver-ZH-*-source.zip` 提供。滚榜引擎的上游源码基线固定为 `202a278e61b850e0a9305c578e169efd62baf55b`。

```sh
git clone https://github.com/Echo-Fan-Mor/icpc-resolver-zh.git
cd icpc-resolver-zh
git clone --branch v2.7.1470 --depth 1 https://github.com/icpctools/icpctools.git icpctools-upstream
python3 build.py
```

已经解压源码包时，在解压目录执行最后两条命令即可。

构建结果位于 `dist/`。在 macOS 上用 `python3 build.py --mac-app` 同时生成自带 Java 的 `.app`。编译阶段使用上游仓库随附的依赖，无需访问网络。

`python3 build.py --windows` 可在 macOS、Linux 或 Windows 上生成 Windows x64 包。首次打包下载并校验 [Temurin 25.0.5.1+2 Windows x64](https://github.com/adoptium/temurin25-binaries/releases/tag/jdk-25.0.5.1%2B2) 与 [Noto Sans CJK SC 2.004](https://github.com/notofonts/noto-cjk/releases/tag/Sans2.004)，缓存位于 `build/windows-deps/`。Java 与字体的许可证随包附带。

发布时可加上 `--source-archive v1.0.2`，从对应的本地 Git 标签生成源码 ZIP。

项目使用 [ICPC Software License](https://github.com/icpctools/icpctools/blob/v2.7.1470/LICENSE)，发布包包含许可证。上游源码、`patches/`、`translations/` 和 `src/` 可用于重建整个应用。
