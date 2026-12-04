# 仓库维护指南

## 分支与范围

| 分支 | 用途 |
| --- | --- |
| `main` | GitHub 首页和 v1 桌面版。首页中的正式下载与使用链接应指向已发布版本。 |
| `codex/maint/v2` | v2 导播台、网页揭榜、对应桌面引擎及运行包。 |
| `codex/feat/<主题>`、`codex/fix/<主题>` | 功能和修复，每个分支对应一项变更。 |
| `codex/docs/<主题>`、`codex/chore/<主题>` | 文档和工程维护。 |
| `codex/release/v2.x.y` | 临时发版分支，用于提交版本说明和准备发布。 |

主题使用小写英文和连字符。从目标维护分支的最新远程提交创建工作分支。两条维护线都需要的修复，分别对各自分支提交和验证。

```sh
git fetch --prune origin
git switch -c codex/fix/example origin/codex/maint/v2
```

## 提交与合并

1. 提交标题使用 `<类型>(<范围>): <动作>`，例如 `fix(live-board): 修正提交队列排序`、`docs(readme): 更新启动说明`。类型可用 `feat`、`fix`、`docs`、`test`、`refactor`、`chore` 或 `ci`。提交内容包含本次改动和必要说明。构建缓存、本地上游克隆和发布 ZIP 放在 Git 忽略的目录。
2. 推送工作分支，向对应维护线开 Pull Request。说明变更范围和验证结果。v2 可运行 `node --test live-board/test/*.test.mjs`。涉及引擎时，按[构建说明](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/blob/codex/maint/v2/docs/README.md#构建与测试)运行集成测试。v1 改动按[桌面版说明](https://github.com/Echo-Fan-Mor/icpc-resolver-zh/blob/main/README.md#桌面版-v1)验证相关功能。
3. 审核改动并等适用检查通过后，使用 **Squash and merge**。合并标题遵循同一提交格式。合并后删除工作分支，再用 `git fetch --prune origin` 更新远程跟踪引用，并在对应本地维护分支上运行 `git pull --ff-only`。

## 更新说明与打包

- 在目标分支的工作树编辑根 `README.md`。`main` 的首页链接两条产品线，本地构建说明对应 v1。`codex/maint/v2` 的 README 说明 v2 的源码和用法。下载链接指向已发布标签，开发命令使用对应维护分支。
- 更新运行包说明时编辑该分支的 `README.runtime.md`。构建时它会成为运行包内的 `README.md`。源码 ZIP 使用同一提交的仓库根 README。变更功能、启动命令或包内结构时，同步核对两份说明及其链接。
- PR 检查会打开生成的运行包，验证 README 来源。`--source-archive` 要求预先检出目标标签并保持工作树干净。v2 发行打包使用 `--for-release` 和空的输出目录，组包脚本会核对源码提交及三种运行包内的说明。

## 发布

从 `codex/maint/v2` 开发版创建临时发版分支，把发行说明放入 `docs/releases/v2.x.y.md`，向维护分支提交 PR。审核通过后，将 Squash merge 的提交标题设为 `chore(release): v2.x.y`。合并推送触发跨平台打包和测试，通过后由 GitHub Actions 创建同名标签和 GitHub Release。

正式版本由 `v1.x.y`、`v2.x.y` 标签定位。历史快照使用 `archive/` 前缀的标签。发布后的标签和维护线提交保持可追溯，后续修正通过新的提交或版本发布。
