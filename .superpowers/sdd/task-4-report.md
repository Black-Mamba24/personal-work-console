# Task 4 报告：实现 AI资讯 React 插件

## 状态

`DONE_WITH_CONCERNS`

## TDD 证据

### RED

1. 先创建 `apps/desktop/src/plugins/ai-news/AiNewsPlugin.test.tsx`，包含每日资讯、热点资讯、定时刷新、当前 Tab 手动刷新、保留旧结果、分页和无缓存失败场景。
2. 在组件文件不存在时运行：

   ```bash
   PATH=/Users/ssry/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:/Users/ssry/project/personal-work-console/.worktrees/codex/0005-ai-news-plugin/node_modules/.bin:$PATH vitest --run src/plugins/ai-news/AiNewsPlugin.test.tsx
   ```

3. 结果符合预期：Vite 报错 `Failed to resolve import "./AiNewsPlugin"`，测试套件为 `0 test`，失败原因是组件尚未创建。

### GREEN

1. 实现 `AiNewsPlugin`，仅使用组件内存态；初始挂载和定时器刷新每日与热点资讯，手动刷新仅调用当前 Tab 的加载函数。
2. 请求使用挂载标记和各自递增的 request id，卸载后不回写状态，旧请求也不覆盖新请求结果；清理函数取消 interval。
3. 首轮组件测试发现 fake timer 下的 `waitFor` 不会自行推进，改为 `act` 刷新微任务，保持原验证语义。
4. 自审发现默认参数中的内联 `now` 函数会在重渲染时改变 effect 依赖，造成重复刷新。补充回归测试后，现状运行未产生测试汇总并卡在首次状态更新；将默认时间函数提升为模块级稳定引用后恢复正常。
5. 最终运行同一聚焦命令：`1 passed`，`7 passed`，退出码 `0`。

## 文件变更

- `apps/desktop/src/plugins/ai-news/AiNewsPlugin.tsx`
  - 新增 AI资讯 React 组件、每日/热点视图、状态提示、分页、刷新与失效请求保护。
- `apps/desktop/src/plugins/ai-news/AiNewsPlugin.test.tsx`
  - 新增 7 个组件行为测试，包括生产默认时间回调的稳定性回归测试。

## 验证

- 聚焦 Vitest：通过，`7/7`。
- `tsc --noEmit`：本任务文件的错误已清除，但整个桌面应用仍失败，原因是 `apps/desktop/src/workbench/WorkbenchPage.tsx` 尚未为新增 `ai-news` 插件 ID 补齐三个 `Record<PluginId, ...>` 映射。该工作台集成文件明确不属于 Task 4，未修改。
- `git diff --check`：通过，无空白错误。

## 自审

- 未修改 `aiHotClient`、工作台集成、CSS、README、Tauri、插件契约或既有健康/JSON/二维码插件。
- 不读取或写入 AppState，也不引入持久化。
- 每日 score 前两名标题使用 `strong`；热点列表每页 10 条，超出时显示可用的上一页/下一页控制。
- 初次失败且无缓存显示 `AI资讯加载失败`；刷新失败且已有缓存显示 `刷新失败，已保留上次结果`。

## 关注项

- 完整 TypeScript 检查被尚未完成的工作台 `ai-news` 集成阻塞。组件的聚焦测试已通过；待负责工作台集成的任务补全上述三个映射后，应重新运行 `tsc --noEmit`。

## Task 4 Review 修复

### 修复内容

1. `formatShanghaiTime` 先验证 `Date#getTime()`；无效的 `publishedAt` 返回空字符串，不再传入 `Intl.DateTimeFormat`，因此热点资讯仍可正常渲染且不显示无效时间。
2. 缓存刷新期间保留原有资讯，并在 `ready + refreshing` 状态显示 `正在刷新 AI资讯...`。

### 回归测试

- 新增缓存刷新中的可见状态测试，确认旧结果仍在页面上。
- 新增无效热点时间测试，确认 `not-a-date` 不会阻塞热点 Tab 渲染。
- 聚焦 Vitest：`9/9` 通过。
- `git diff --check`：通过。

### 剩余关注项

- 原报告中的完整 TypeScript 检查阻塞仍存在，原因是工作台集成尚未补齐 `ai-news` 插件映射；本次按任务边界未修改该文件。

## Task 4 Re-review 修复：非法热点时间的空分隔符

### 修复内容

- 热点条目先保存 `formatShanghaiTime(item.publishedAt)` 的结果，再使用该格式化字符串判断是否追加时间分隔符。
- 非法时间现在渲染为 `AIHot · 1 个来源`，不再渲染 `AIHot ·  · 1 个来源`。

### 回归测试

- 在“热点资讯的无效时间不阻塞热点渲染”测试中新增 metadata 正向断言和空分隔符反向断言。
- 先验证旧实现失败：1 个测试失败，DOM 显示 `AIHot ·  · 1 个来源`。
- 修复后运行指定聚焦命令：9/9 通过，退出码 0。

### 范围

- 仅修改 `AiNewsPlugin.tsx`、`AiNewsPlugin.test.tsx`，并追加本报告；未修改其他代码文件。
