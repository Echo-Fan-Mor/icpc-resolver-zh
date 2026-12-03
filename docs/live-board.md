# 竞赛直播台实施文档

[返回文档索引](README.md)

直播台面向 ICPC 罚时赛。指定的长春 HUD 在左侧显示评测队列、最新过题和各题评测统计，右侧显示实时榜单。本项目按需求采用三个区块。左侧显示过题统计和提交队列，右侧显示主榜，窄屏优先显示主榜。一次数据更新同时驱动三个区域。新增通过时高亮题格，排序变化时移动队伍行。[长春 HUD](https://rank.iccpc.cn/r/8a3a28e3-f6b3-4a58-b4ac-fa8039fb2c72/screen/hud) · [ICCPC 公开导播说明](https://rank.iccpc.cn/r/1989b4be-6119-4676-86bd-3fb465f558ca/live)

## 已有实现与复用决策

| 已有项目 | 核对过的实现 | 直播台采用方式 |
| --- | --- | --- |
| **XCPCIO Board v0.100.2** 与本地牛客演练 | 本地构建目录的 `xcpcio-local/pull_nowcoder.py` 从 `real-time-rank-data` 拉赛时榜，先查第一页，再以最多四路并行补齐。脚本校验比赛、页码、总行数和 UID，用原子替换向 XCPCIO 提供 `contest / teams / submissions` 的 `allInOne` 文件。`useQueryBoardData.ts` 读取文件，`rank.ts` 计算榜单。`resolver.ts`、`resolver-operation.ts` 和 `useResolverPlayback.ts` 把逐格揭晓建模成队伍、题目、前后状态，由 UI 逐步播放。 | 沿用公开赛时榜请求、并行分页校验及完整快照。直播台采用牛客返回的名次、罚时和逐题成绩。演练脚本为了适配 XCPCIO 曾把失败和待判次数展开成合成提交，直播台以原始计数显示待判汇总。 |
| **ICPC 滚榜中文版 / ICPC Tools Resolver v2.7.1470** | `EngineCheck` 经 `DiskContestSource` 检查完赛与判题完成情况。上游 `NDJSONFeedParser` 按事件类型和 ID 更新对象，`RESTContestSource` 以 `since_token` 续读。`ResolverLogic.resolveSubmissionImpl` 写入所选队伍题目的正式判决，再读取新题格。比赛模型按题数、罚时、最后解题时间排序，投屏以队伍行上移表现重排。仓库补丁另有只滚榜、题格风格、双榜与底纹。 | 沿用 Event Feed 格式、仓库样例、ICPC 罚时口径和判决触发题格更新再重排的时序，在浏览器用前后快照启动动画。打星队伍混排并以 `★` 标记，导播可选择是否将其计入直播名次。赛后从榜尾逐步揭题和颁奖继续走现有 Resolver 流程。 |

牛客罚时字段使用毫秒，直播台保留牛客行序并在显示时换算分钟。Event Feed 路径按 Resolver 逐题取整到分钟。牛客公开榜和 Resolver 各自保留原排序口径。[XCPCIO 源码](https://github.com/xcpcio/xcpcio/tree/b60d78f) · [Resolver 上游文档](https://github.com/icpctools/icpctools/blob/v2.7.1470/Resolver/README.md) · [牛客赛后导出说明](https://www.nowcoder.com/discuss/883755054304354304)

## 启动与集成

需要 Node.js 22+。运行包内可用 `Start-Live-Board.bat`（Windows）或 `Start-Live-Board.command`（macOS/Linux）启动并打开浏览器。在仓库根目录也可使用下列命令。端口默认 `4173`，可通过 `--port` 调整。

```sh
# 启动导播台，内置演练每 5 秒产生一次提交或判决变化
node live-board/server.mjs --open

# 牛客公开赛时榜单，ID 可替换为该场牛客比赛链接
node live-board/server.mjs --nowcoder 134527 --interval 30

# 赛事方提供的公开 Contest API Event Feed，地址需换成实际接口
node live-board/server.mjs --feed-url 'https://contest.example/api/contests/station/event-feed'

# 本地文件可由赛事方适配器持续追加，也可用完整 NDJSON 原子替换
node live-board/server.mjs --feed-file './samples/event-feed.ndjson' --interval 2
```

1. 打开 `http://127.0.0.1:4173/`。选择牛客、HTTP Event Feed、本机 NDJSON 文件或内置演练，输入所需信息后点「一键连接」。确认标题、题数和数据状态，可选择「显示实名」。
2. 点击「一键开播」切换并打开投屏。控制台可复制 `http://127.0.0.1:4173/screen/hud?clean=1` 用作同机 OBS 浏览器来源。初始尺寸可用 `1920×1080`。普通浏览器可直接点击全屏。演练中「逐光」会过题并从第 3 位升至第 2 位。本机 NDJSON 样例可检查封榜。
3. 赛后由赛事方导出最终 Event Feed 或 Contest Package，在导播台选择「准备网页揭榜」，或载入桌面 Resolver。两者共用原 Resolver 的完赛检查和揭榜顺序。`/api/snapshot` 继续提供直播画面使用的可见状态。[网页揭榜与合并方案](resolver-integration.md)

### 新版实现

| 需求 | 实现和改动范围 | 注意事项 |
| --- | --- | --- |
| 比赛标题和题目同步 | 牛客适配从公开比赛页面的 `window.pageInfo.name` 取得赛事名，校对比赛 ID，每轮与排名一起同步。题目 ID、题号、标题和顺序参与分页校验和视图刷新。投屏页更新标题栏、表头、题格和逐题统计。涉及 `nowcoder.mjs`、`sources.mjs` 和 `public/app.js`。 | 标题单独读取失败时，成绩可继续更新。导播台提示继续显示最近一次成功标题。首次失败时可用 `--title` 设置备用值，否则显示带 ID 的通用标题。牛客页面结构变化时会产生提示。 |
| 显示实名 | 牛客适配将公开榜单的 `realName` 或 `customInfo.realName` 解析成姓名。开启后，实时榜、提交队列、姓名悬浮提示及 OBS 画面都使用同一份显示名，榜单隐藏学校副标题。投屏快照和 SSE 共用同一字段投影，控制台仅记录可展示的姓名数量。涉及 `display-names.mjs`、`nowcoder.mjs`、`control.mjs`、投屏和控制台。 | 能明确分离的学号等附注会被去掉。缺少或无法安全提取姓名时，使用可展示的队伍名，再回退到「未提供姓名」。关闭开关会恢复原队伍名与学校展示。队伍和提交的内部关联键继续用于滚榜与队列更新。 |
| 可视化连接与开播 | `public/control.*` 提供表单、连接状态、投屏状态和 OBS 地址。`control.mjs` 将候选连接和当前投屏分开，`server.mjs` 提供控制接口和独立 SSE。 | 连接失败或同步中断会显示原因。连接新比赛时旧画面继续更新，只有成功开播才切换。浏览器拦截新标签页时，可从控制台点击「打开当前画面」。控制台监听本机回环地址。 |

### 打星选手计入名次

导播台「连接结果」里的「打星选手计入名次」对应 `includeUnofficialInRanking`，每个新连接默认关闭。预连接下一场时，可在「投屏画面」单独调整在播比赛。命令行参数 `--include-unofficial-in-ranking` 可为启动时连接的比赛预先开启。

| 设置 | 名次列 |
| --- | --- |
| 关闭 | 打星选手显示 `★`，名次只计正式选手。 |
| 开启 | 正式和打星选手共同编号，打星选手显示数字及 `★`。 |

例如，行序为「打星甲、正式乙、正式丙」且成绩各异，关闭时显示 `★、1、2`，开启时显示 `1★、2、3`。两种名次都按既定行序计算，有并列时共用名次，下一组按累计人数编号。牛客混排用源名次、解题数和毫秒级罚时确定并列，纯正式榜沿用源名次。Event Feed 与演练沿用解题数、罚时和末次解题时间判断并列。

此设置适用于直播榜单及 OBS 画面的名次列，以及两者使用的投屏快照 `rows[].rank`。数据源先确定行序和成绩，服务端投屏时只选择对应的名次值。首名高亮仍以正式名次为准。过题数、罚时、题格、统计、提交队列和滚榜动画继续使用原有数据。

### 浅色和深色主题

导播台与普通投屏页的右上角都有「深色模式」开关，默认浅色。主题存入当前浏览器、当前站点的 `localStorage`（键名 `icpc-live-board.theme`），刷新后恢复。同站点且共享浏览器存储的标签页即时同步。

切换时页面配色即时更新，开关滑块与轨道使用 160 毫秒过渡。浏览器启用减少动态效果时，开关直接切换。OBS 净画面隐藏主题与全屏按钮，普通净画面链接继承浏览器主题。导播台复制的 OBS 地址附带 `theme=light` 或 `theme=dark`，独立 OBS 浏览器也能按地址使用指定主题。

### 投屏窗口与比赛进度

- 在 `/screen/hud` 拖动窗口标题栏即可移动面板。窗口限制在顶部工具栏下方的可视区域内，调整浏览器尺寸或切换全屏时会自动修正位置。点击窗口或将键盘焦点移入窗口会将其置顶，面板内容可各自滚动。
- 按 `1`、`2`、`3`，或点击顶部对应按钮，可以开关过题统计、提交队列、实时榜单。再次打开时恢复窗口位置并将焦点移入窗口。布局和开关状态保存在当前页面，刷新后恢复默认布局。OBS 净画面隐藏窗口按钮，仍可在交互模式使用快捷键。
- 顶部「比赛进度」用比赛开始和结束时间计算已用时占比，随倒计时更新。开赛前显示 0%，结束后显示 100%，封榜期间继续计时。未取得比赛时间时显示等待状态。赛后揭榜页显示其自身的播放进度。

### 数据源与显示口径

牛客普通赛在赛中可能返回尚未生效的赛时过滤标记。每一页都须确认比赛未结束、响应原因为 `NOT_ENDED`、赛后榜单和补题追加均未开放，才可接受这种响应。上游返回零页时，直播台仍可显示题目、比赛状态和倒计时。

牛客重现赛返回 `REPLAY_CONTEST`，赛时过滤标记可能为未应用。适配器在确认赛后榜单和补题追加均关闭后接受该响应，并继续检查比赛 ID、赛制、分页和题目的一致性。普通完赛仍请求 `onlyContestRank=true`。

开赛前，牛客可能以 HTTP 200 返回业务码 `1` 和「比赛尚未开始」。导播台显示「等待开赛」，从比赛页读取标题和开赛时间，并继续探测。开赛前后一分钟内约每 10 秒检查一次，已知开赛时刻会安排一次检查。首份完整榜单验证通过后即可开播。在播比赛与候选连接分别更新。

| 数据源 | 三个区域的数据 | 更新与故障处理 |
| --- | --- | --- |
| 牛客 | 计榜数据继续使用 `onlyContestRank=true`。逐条队列使用比赛页的公开提交列表，按实际提交时间保留最近 30 条。若该场限制查看提交或列表读取失败，显示榜单提供的待评测汇总。封榜期间遮蔽封榜时点及以后的逐条判决。 | 默认每 30 秒轮询。并行读取后续榜单页，校验比赛、时间、赛制、题目、页数、队伍 ID 及正式排名。榜单错误时保留上次完整画面并退避。 |
| ICPC Event Feed | 用真实 `submission.id` 构建倒序最近 30 条队列。`judgements` 经 `judgement-types` 区分通过、计罚错误和免罚判决。总提交包含收到的赛时公开提交，题格罚时计首次通过前的计罚尝试。更正、删除或重判会重新计算快照。 | 文件默认两秒检查一次，半写入或解析出错时保留上次画面。HTTP 逐行读取，短时间内收到的记录合成一帧。断线后按 `since_token` 续读，来源拒绝令牌时重新同步。45 秒无数据或心跳会重连。 |
| 演练 | 内置 14 支虚构队伍和 8 道题，队列和榜单共用 Event Feed 计算。 | 随时间追加提交与判决，可离线使用。重启回到演练初始状态。 |

逐条队列按提交时间倒序显示，最新提交在顶部。判决和重判按提交 ID 更新原有行。新提交把较早记录向下推，超过 30 条时只从末尾淘汰超出的最早记录。窗口上限仅用于展示，计分和统计仍按各数据源原有口径计算。

Event Feed 的封榜起点取赛事状态或比赛元数据给出的较早冻结时刻。此时起提交的判决只体现为待判或待揭，过题统计、名次与队列共用这条规则。收到已生效的 `state.thawed` 后恢复公开判决。`ended`、`finalized` 和 `end_of_updates` 分别表示比赛、正式结果或数据流状态，公开解冻由独立字段驱动。内置封榜样例以待揭状态结束。HTTP 输入面向公开或经赛方提前过滤后的流。

## 模块、实施步骤与协作边界

| 工作包 | 文件与职责 | 实施及交付要求 |
| --- | --- | --- |
| A · 公开源采集 | [nowcoder.mjs](../live-board/nowcoder.mjs) 负责牛客请求、字段校验与汇总。[sources.mjs](../live-board/sources.mjs) 管理本地文件和 HTTP 流。 | 先取得可重放的脱敏原响应，校对分页与赛时范围，再写适配。轮询适配实现 `load()` 并返回公共快照，推送适配实现 `stream(publish, fail)`。跨平台接入可优先输出已有 Event Feed。 |
| B · 可见性与赛制 | [feed.mjs](../live-board/feed.mjs) 负责事件合并、封榜、逐题计分与名次。 | 用稳定 ID 合并队伍、题目、提交及判决；在发布前应用封榜规则；验证封榜边界、重判、首解、并列、打星与赛后提交。赛制或封榜语义变动连同规则说明和测试提交。 |
| C · 快照分发 | [server.mjs](../live-board/server.mjs) 提供 CLI、最近一次成功快照、健康状态和 SSE。 | 启动时发连接中状态，取得完整快照后发布。失败时保留前次内容并标记「数据暂停」。恢复后发当前完整快照。所有面板消费同一个 `revision`。 |
| D · 投屏与动画 | [public/](../live-board/public/) 渲染统计、队列和榜单。 | 按题目 ID 和队伍 ID 更新 DOM。排名变化前后读取位置并动画移动，题格新增通过时高亮。分别验收首次同步、重连和减少动态效果偏好。检查 16:9、窄屏、滚动区、空状态和中英文队名。 |
| E · 场务联测 | [sources.test.mjs](../live-board/test/sources.test.mjs)、仓库演练样例及赛事的公开测试流。 | 先跑离线用例，再用目标赛事源核对题格和名次，演练封榜、断线与恢复，最后在 OBS 检查文字和画布尺寸。采集与计分负责数据对照，投屏负责观众侧检查。 |

### 接口约定

- `GET /api/snapshot` 返回 `{ version: 1, revision, health, updatedAt, data }`。`health` 为 `connecting`、`ready` 或 `stale`，`updatedAt` 为最近成功同步的 Unix 毫秒时间。首次成功前 `data` 为 `null`。`GET /api/stream` 在连接时和更新时发送相同结构的 SSE 事件。
- `data` 包含 `contest`、`source`、`problems`、`rows`、`totals` 和 `queue`。`contest` 有 `id`、`title`、`startedAt`、`endedAt` 与 `phase`。`problems` 和 `rows` 使用稳定字符串 ID，`cells[].problemId` 对应 `problems[].id`。题格缺省表示未尝试。`rank` 是当前设置下的展示名次，打星计名次关闭时打星队伍的 `rank` 为 `null`。`minute` 和 `penaltyMinutes` 的单位是分钟。
- `queue.mode` 为 `submissions` 或 `summary`。前者使用真实 `id`、`teamId`、`team`、`problem`、`status`、`verdict` 和 `minute`，后者使用 `teamId`、`team`、`problem`、`status` 和 `count`。`totals.solves` 计队伍与题目组合，`totals.attempts` 和 `totals.pending` 的计数范围见数据源约定。
- `GET /api/control` 和 `GET /api/control/stream` 提供候选连接和在播连接的状态及统计。候选连接的 `health` 为 `waiting` 时，`contest` 是用于赛前显示的比赛信息。首份完整榜单验证通过后进入 `ready`。同源 `POST /api/control/*` 路由处理连接、开播、显示实名和打星计名次。后者使用 `POST /api/control/ranking`，请求体为 `{ id, enabled }`。开播与显示设置使用连接 ID，过时的操作请求会收到错误。

### 多模型协作接入点

按工作包分配模型或协作者。A 与 B 先固定源字段及脱敏样例，D 可用 `/api/snapshot` 的演练输出并行开发。C 在公共快照字段稳定后集成，E 维护同一份验收数据。交付说明包含输入样例、影响的契约字段、复现命令、验证结果和未确认的假设。破坏兼容的改动需要提升接口版本。

适配工作使用 `fetchNowcoder` 的分页依赖注入和 `createSource` 的发布接口。判分工作使用 `EventFeed.apply/snapshot` 配合固定时间重放。投屏工作使用 `version: 1` 的脱敏快照或 SSE 演练。复核工作使用单测、浏览器和场务对照表。模型输出经代码或样例复核后纳入仓库。直播运行时由确定性代码判分并更新画面。

## 验收与范围

```sh
node --test live-board/test/*.test.mjs
```

离线验收覆盖过题重排、封榜与公开解冻、重判与删除、文件半写恢复、牛客分页完整性以及待判汇总。已在本地 Chromium 测试宽屏和窄屏画面，并用模拟 HTTP 测试封榜、断线保留快照和令牌续读。牛客小白月赛 132 公开赛时榜实测读取 15 页，共 713 支队伍或选手、6 道题。正式赛事仍需用当场公开接口比对官方榜单，并在 OBS 实际画布完成彩排。当前范围是 ICPC 罚时赛及同机 OBS 和浏览器。IOI 得分赛、受保护来源的凭据接入及多场比赛切换可按工作包扩展。
