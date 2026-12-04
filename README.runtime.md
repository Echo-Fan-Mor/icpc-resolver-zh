# ICPC 竞赛导播台 v2 运行说明

## 快速上手

完整解压运行包，安装 Node.js 22 或更高版本，并用 `node --version` 确认安装成功。通用便携包运行网页揭榜或桌面版还需要 Java 17+。Windows x64 离线包与 macOS Apple 芯片应用已内置 Java。

| 运行包 | 启动导播台 | 启动桌面滚榜 |
| --- | --- | --- |
| Windows x64 | 双击 `Start-Live-Board.bat` | 双击 `Start-Resolver.bat` |
| macOS Apple 芯片 | 双击外层的 `Start-Live-Board.command`，与 `ICPC 滚榜.app` 放在同一目录 | 打开 `ICPC 滚榜.app` |
| 通用便携包 | Windows 双击 `Start-Live-Board.bat`，macOS 双击 `Start-Live-Board.command`，Linux 运行 `sh Start-Live-Board.command` | Windows 双击 `Start-Resolver.bat`，macOS 或桌面 Linux 运行 `sh 启动滚榜.command` |

从[本机导播台](http://127.0.0.1:4173/)点击「打开当前画面」，即可查看内置演练。保留启动窗口，按 `Ctrl+C` 停止服务及同步。端口被占用时，可在具备 `live-board/` 的运行目录执行 `node live-board/server.mjs --port 4180 --open`。

## 直播与揭榜

1. 连接牛客公开比赛、本地文件或赛事方提供的 Event Feed，核对比赛标题、队伍和题目后点击「一键开播」。重现赛使用该场自己的 ID。
2. 打开[直播投屏](http://127.0.0.1:4173/screen/hud)，按需拖动标题栏交换固定槽位，或聚焦一个窗口。OBS 可使用[直播净画面](http://127.0.0.1:4173/screen/hud?clean=1)。
3. 赛后载入判题齐全的 Event Feed 或已解压的 Contest Package，点击「准备网页揭榜」，再打开[揭榜投屏](http://127.0.0.1:4173/screen/resolve)。可选择「只滚榜」或「完整颁奖」。

[直播数据与投屏设置](docs/live-board.md) · [网页揭榜与奖项](docs/resolver-integration.md) · [桌面滚榜](docs/desktop.md) · [离线样例](samples/README.md) · [许可证](LICENSE)
