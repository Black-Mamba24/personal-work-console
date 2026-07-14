# Task 3: 前端 AIHot 解码、日期和高亮逻辑报告

## 状态

已完成授权范围内的 AIHot 客户端和单元测试，并创建提交 `559eca0 feat: add aihot client decoder`。

## TDD 证据

### RED

先创建 `apps/desktop/src/plugins/ai-news/aiHotClient.test.ts`，随后在 `apps/desktop` 目录运行：

```sh
PATH=/Users/ssry/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:/Users/ssry/project/personal-work-console/.worktrees/codex/0005-ai-news-plugin/node_modules/.bin:$PATH vitest --run src/plugins/ai-news/aiHotClient.test.ts
```

结果为预期失败：Vitest 报错 `Failed to resolve import "./aiHotClient"`，因为实现文件尚不存在；测试套件未执行任何测试。

### GREEN

创建最小实现后，使用同一命令重新运行：

```text
Test Files  1 passed (1)
Tests       7 passed (7)
```

覆盖的行为：

- Tauri 固定命令及参数。
- Asia/Shanghai 的今天、昨天和 `since` 计算。
- 每日资讯的必要字段解码、日期过滤与分组。
- 有限分数的稳定 TOP2 高亮。
- 缺少 `items` 的错误信息。
- 热点资讯的顺序、可选字段和来源数量解码。

## 修改文件

- `apps/desktop/src/plugins/ai-news/aiHotClient.ts`
- `apps/desktop/src/plugins/ai-news/aiHotClient.test.ts`

## 实现说明

- 通过 `invoke<string>` 调用 Task 2 提供的 `fetch_aihot_selected_items` 与 `fetch_aihot_hot_topics`，并只在客户端解析 JSON。
- 使用原生 `Intl.DateTimeFormat` 生成上海日期键；未添加日期库或依赖。
- 对不可信响应先验证 `items` 数组，再跳过每日资讯的缺失必要字段条目。
- 每日资讯仅保留今天和昨天，按发布时间降序排列；高亮只考虑有限数值分数，并在并列时保持输入顺序。

## 自审

- 已确认实现仅修改本任务拥有的两个源文件；未修改工作台集成、React 组件、CSS、README 或既有插件。
- `git diff --check` 通过。
- 聚焦测试通过，且 RED 失败原因与新增模块严格对应。
- 实现严格采用任务简报中的接口、命令名、错误文案与固定值。

## 关注项

执行 `tsc --noEmit` 时失败，但失败位于本任务授权范围外的 `src/workbench/WorkbenchPage.tsx`：三个 `Record<PluginId, ...>` 映射尚未包含 `"ai-news"`。这是 AI News 后续工作台集成任务需要完成的改动；本任务未修改该文件，因此不能在此处修复。

## Review 修复：非法每日发布时间

### 问题

每日资讯解码只检查 `publishedAt` 是非空字符串。上游返回不可解析的时间字符串时，后续 `getShanghaiDateKey(new Date(item.publishedAt))` 会抛出 `RangeError: Invalid time value`，导致整次每日刷新失败。

### 修复

- 在 `decodeNewsItems` 中验证 `publishedAt` 解析后的时间戳；解析失败的每日记录直接跳过。
- 新增回归测试，验证一条非法记录不会阻止合法每日资讯进入今天分组。

### 验证

```text
Test Files  1 passed (1)
Tests       8 passed (8)
```

使用命令：

```sh
PATH=/Users/ssry/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:/Users/ssry/project/personal-work-console/.worktrees/codex/0005-ai-news-plugin/node_modules/.bin:$PATH vitest --run src/plugins/ai-news/aiHotClient.test.ts
```

`git diff --check` 通过。修改仍限制在本任务拥有的两个 AIHot 客户端文件内。

## Review 二次修复：严格校验 AIHot 每日时间戳

### 问题

`new Date(publishedAt).getTime()` 会接受并规范化 `2026-02-30T01:00:00.000Z` 这类不存在的日历日期，导致非法资讯被错误展示。

### 修复

- 新增 `isValidAiHotTimestamp`，要求时间戳可解析且 `new Date(value).toISOString() === value`。
- 每日资讯解码遇到格式非法或日历日期非法的 `publishedAt` 时直接跳过。
- 新增回归测试，验证 `2026-02-30T01:00:00.000Z` 不会进入当天分组。

### 验证

先运行新增回归测试，旧实现按预期失败：非法日期被规范化后进入 `2026-03-02` 的“今天”分组。

修复后使用指定命令验证：

```text
Test Files  1 passed (1)
Tests       9 passed (9)
```

`git diff --check` 通过；修改仍限制在 `aiHotClient.ts` 和 `aiHotClient.test.ts`，未触及其他授权外文件。
