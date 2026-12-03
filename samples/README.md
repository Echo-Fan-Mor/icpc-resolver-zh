# 演练数据与校徽素材

[返回项目说明](../README.md)

| 数据 | 适用场景 |
| --- | --- |
| [校徽投屏演练赛](logo-demo/) | 4 所虚构学校。点「载入示例」即可打开，可检查经典和深浅外榜的校徽显示。 |
| [中文演练赛](event-feed.ndjson) | 4 支队伍的单文件样例，可用「选择…」打开。 |
| [牛客小白月赛 132](nowcoder-134527.ndjson) | 12 名选手、89 条计榜提交，适合演练牛客单榜。 |
| [雏鸟杯合并榜](nowcoder-141369-dual.ndjson) | 82 名正式选手、88 名打星选手，适合演练 IOI 得分赛与打星混排。 |
| [雏鸟杯正式榜](nowcoder-141369-formal.ndjson) 与 [打星榜](nowcoder-141369-star.ndjson) | 配对使用，演练「合并双榜」。 |

比赛包的校徽放在 `organizations/<学校 ID>/logo.png`。[三校白底校徽素材](school-logos-white.zip)随样例提供，校徽用于标识对应院校。也可同时提供 `logo.light.png` 和 `logo.dark.png`，分别用于浅色和深色底。选择整个比赛包目录，或直接选择包内的 `event-feed.ndjson`，均可加载本地校徽。

<details>
<summary>牛客样例的数据来源与计分口径</summary>

两个牛客样例均由公开榜单和提交数据转成 ICPC Event Feed，选手昵称和记录 ID 已替换为演练编号，封榜时间设为最后 60 分钟。

- 小白月赛 132 按牛客导出说明排除了 1 条编译错误。评测开始与结束时间采用提交时间，奖项字段留空。牛客公开榜单按秒累计罚时，Resolver 按题取整到分钟，示例中同为 167 分钟的第 6、7 名按最后解题时间互换。[比赛原榜](https://ac.nowcoder.com/acm/contest/134527) · [牛客导出说明](https://www.nowcoder.com/discuss/883755054304354304)
- 雏鸟杯双榜包含 15 题和 2,444 条公开赛时提交。演练按 Resolver 的计分与同分排序方式揭晓，由工具生成奖项。[比赛原榜](https://ac.nowcoder.com/acm/contest/141369)

</details>
