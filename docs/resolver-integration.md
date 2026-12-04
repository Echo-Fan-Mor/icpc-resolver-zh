# Resolver 合并与 HTML 揭榜

[返回使用入口](../README.md)

导播台统一操作比赛直播、赛后揭榜和投屏。原 ICPC Tools Resolver v2.7.1470 继续负责赛后计分和揭榜顺序，网页直播与网页揭榜共用榜单、题格、排名行移动和主题组件。最终名次与得分由原 Resolver 产生。

## 启动

1. 安装 Node.js 22+、Python 3、Git 和 JDK 17+。在仓库根目录拉取固定的上游版本并构建一次。已有该版本检出时可用 `build.py --upstream <检出目录>`。

   ```sh
   git clone --branch v2.7.1470 --depth 1 https://github.com/icpctools/icpctools.git icpctools-upstream
   python3 build.py --unpacked
   node live-board/server.mjs --reveal demo
   ```

2. 打开 [导播控制台](http://127.0.0.1:4173/#web-resolver)和[揭榜投屏](http://127.0.0.1:4173/screen/resolve)。演练先停在封榜画面。点击「开始播放」自动逐队揭晓，也可逐步推进、回退或回到封榜。普通投屏支持空格播放或暂停，`F` 下一步，`B` 上一步，`0` 重置。
3. 正式使用时，在同一导播台选择「本机文件或比赛包」，输入路径或点击「选择本机数据」，再点「准备网页揭榜」。揭榜接受 NDJSON、JSON、XML 和已解压的 Contest Package，要求比赛完赛且所有提交已判。包内 `event-feed.ndjson` 也可用于直播。牛客赛后揭榜使用赛事方提供的完整 Event Feed。
4. 在「网页揭榜」区域调整滚动速度和停留时间，再点「应用播放设置」。速度范围为 0.25–4 倍，默认 1 倍。每步停留范围为 0–20 秒，默认 0.75 秒。速度作用于队伍滚动与排名行移动，停留追加到每步的动画时间。播放中调整设置会按新值安排下一步。启用系统「减少动态效果」时，队伍定位和名次更新直接完成。
5. 同机 OBS 使用 `http://127.0.0.1:4173/screen/resolve?clean=1`。手机或平板同网观看时，启动命令加 `--lan-viewers`，再用手机打开 `http://<电脑局域网地址>:4173/screen/resolve?clean=1`。同网观看端只接收当前画面，导播操作仍使用电脑的本机地址。浏览器按宽度布局，窄屏固定排名和队名，并在逐题揭晓时跟随当前题格。

可以直接指定数据和初始播放设置：

```sh
node live-board/server.mjs --reveal samples/nowcoder-141369-dual.ndjson --reveal-speed 1.5 --reveal-hold 0.4
node live-board/server.mjs --reveal samples/logo-demo --reveal-mode ceremony --reveal-style board-dark --reveal-bands both
```

默认从 `dist/ICPC-Resolver-ZH` 加载引擎。引擎另有安装位置时，可传 `--resolver-home <含 launcher.jar 和 lib/ 的目录>`。便携包内置同一套网页代码，解压后可在包内运行 `node live-board/server.mjs --reveal demo`，已有 Java 的运行包优先使用自带 Java。

## 比赛和颁奖操作

| 操作 | 导播台入口和结果 |
| --- | --- |
| 检查数据 | 「数据检查、双榜与照片」→「检查完赛数据」。显示正式和打星队伍、题目、封榜后提交及奖项数，失败原因可在同一区域或本机引擎日志查看。 |
| 正式榜与打星榜合并 | 上方选正式榜，在「正式榜与打星榜」填写打星榜和一个新 NDJSON 路径。原合并工具校验比赛、题目、判题等规则，生成文件会自动选为当前数据。打星可在滚榜中移动，奖牌席位、正式首解和奖项均按正式队伍计算。 |
| 编辑与保存奖项 | 「奖项预览与设置」读取当前比赛。金银铜、名次奖和分组奖可输入数量，填 0 取消对应分配。队伍上限按正式队伍或分组人数校验。可编辑获奖队伍 ID、文案和显示方式，验证后另存 NDJSON，或在当前包保存 `awards.json`。桌面版、网页均可重新读取比赛包的奖项。 |
| 只滚榜或完整颁奖 | 修改「播放内容」后点「应用播放设置」，当前比赛会保留已揭晓的成绩并切换模式。处于颁奖页时切到「只滚榜」，投屏立即返回榜单。完整模式按原 Resolver 步骤显示颁奖页，每页自动停留 3 秒加配置的停留时间。只滚榜为默认模式，奖牌底纹可独立选择。 |
| 投屏风格与字体 | 「应用播放设置」下支持浅色外榜、深色外榜、经典榜单和四类字体。底纹可选奖牌、过题数、两者或关闭。过题数底纹位于队名列，奖牌席位位于名次列并随名次更新。浏览器投屏可移到扩展屏后全屏；桌面启动器提供显示屏枚举和热插拔刷新。 |
| 媒体 | 「载入校徽演练包」快速检查本地校徽。将校徽放在 `organizations/<学校ID>/logo.png`，可选 `logo.light.png` 和 `logo.dark.png`。已有 `teams/<队伍ID>/photo.png` 可用于队伍颁奖页；「牛客公开头像」支持个人赛 UID 或团队赛 TSV，支持进度、停止、重试，并跳过已有照片。单文件下载头像时填写一个比赛包输出目录。 |
| 直播交接 | 已开播的本机 Event Feed 同步到正式完赛、全部判题完成后，点击「从完赛快照准备揭榜」。导播复用最近一次验证成功的完整文件内容和原比赛资源。半写文件或同步异常会保留上次直播快照。 |

校徽按队伍的 `organization_id` 匹配。使用白底三校素材时，把所需 `logo.png` 放在该场比赛对应的学校 ID 目录。

## 合并方案

| 层 | 共用职责 |
| --- | --- |
| 原 Resolver 与 Java 桥接 | `EngineCheck.loadCompleted` 供桌面检查和网页揭榜共用。`WebResolver` 调用 `ResolverLogic` 执行滚榜和颁奖，使用原罚时、总分、名次及判定；`WebAwards` 调用 `AwardUtil` 分配和校验奖项。两端从同一比赛包读取已发布的奖项。 |
| 网页入口与播放 | 同一个 Node 服务管理导播台和两个投屏路由。`operator.mjs` 复用双榜合并和头像工具，管理本机文件、引擎任务及日志。`reveal.mjs` 保存播放计划，只把当前状态和当前颁奖页推给投屏。`media.mjs` 提供主题校徽及当前颁奖页的照片。 |
| HTML 展示 | 实时和揭榜共用 `public/index.html`、榜单渲染和主题。揭榜把焦点动画接到同一张表。得分赛显示总分及部分得分，罚时赛显示过题数及罚时。数据变化时更新已有行和题格 DOM，只有行序变化时才重新排列；移动动画主要处理可见行。 |

赛后步骤中，原 Resolver 先从榜尾选队，再逐题释放封榜后的判决；队伍上升时按调整后的榜尾继续。网页由原引擎提供顺序和数值，浏览器负责滚动、显示与高亮。终榜由同一份完赛数据生成。当网络重连时，投屏得到当前画面并继续跟随导播。

## 验收

```sh
node --test live-board/test/*.test.mjs
ICPC_TEST_RESOLVER_HOME=dist/ICPC-Resolver-ZH node --test live-board/test/reveal.test.mjs
```

用中文演练赛检查冻结、提分、换位与回退。用校徽演练包检查目录与标准 NDJSON 导入、深浅校徽、颁奖、奖项保存和直播交接。用牛客正式与打星样例验证双榜合并、得分和奖项资格。
