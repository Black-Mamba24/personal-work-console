# AI资讯插件与 README 更新技术规格

## 1. 文档状态

- Change ID：`0005-ai-news-plugin-and-readme-refresh`
- 状态：已批准；已完成实施验收
- 日期：2026-07-12
- 产品参考：[Change 0005 增量产品需求](../../prd/iteration-prd.md)

本文档是 Change 0005 已批准的技术规格；本文件是本 change 的唯一代码实施指导文档。

## 2. 用户问题

本 change 解决两个明确问题：

1. 根 README 仍停留在原型阶段，不能帮助开发者启动当前桌面应用，也没有说明当前支持的插件。
2. 用户需要在花生桌面内查看 AIHot 每日精选资讯和当前热点，减少从工作台切换到外部资讯页面的上下文成本。

同时必须保护一个边界：本次新增 `AI资讯` 插件，不得顺手修改健康提醒、JSON 工具、二维码生成器的组件逻辑。

## 3. 目标与成功标准

### 3.1 目标

- 重写根 `README.md`，覆盖当前本地启动、测试、构建、目录结构和插件功能。
- 新增内置插件 `AI资讯`。
- 在插件内提供 `每日资讯` 与 `热点资讯` 两个 Tab。
- 只在插件已添加到工作台时请求 AIHot API。
- 支持启动刷新、添加后刷新、5 分钟自动刷新和手动刷新。
- 只做运行期内存缓存，不持久化 AIHot 数据。
- 对加载、刷新失败、空结果和字段异常提供可见状态。

### 3.2 成功标准

- README 中的命令与当前 `package.json` 脚本一致。
- `AI资讯` 插件可以通过插件库添加到工作台。
- 插件未添加时没有 AIHot 请求和 5 分钟计时器。
- 插件已添加时，启动或添加后立即刷新每日资讯和热点资讯，并每 5 分钟刷新这两组数据。
- 每日资讯按北京时间今天/昨天分组，并把 `score` TOP2 标题加粗。
- 热点资讯读取 `/hot-topics`，超过 10 条时只做本地分页。
- 请求失败或返回异常时，工作台不崩溃。
- 实现不修改健康提醒、JSON 工具、二维码生成器的组件逻辑。

## 4. 非目标

- 不新增前端运行时依赖、状态管理库、数据库或 RSS 解析器。
- 不新增通用 HTTP 代理、通用请求客户端封装或通用外链打开能力；AIHot 因 `User-Agent` 与 CORS 限制，允许在 Tauri 侧增加仅覆盖两个 AIHot 公开端点的最小 HTTP 命令，并只为该命令补充必要 Rust HTTP 客户端依赖；标题跳转只允许通过受 AIHot host 白名单限制的打开命令。
- 不新增账号、云同步、AI API Key、大模型调用、插件市场或远程插件包。
- 不持久化 AIHot 数据，不设计离线缓存、历史归档或数据迁移。
- 不在应用退出后刷新资讯，不引入系统级后台任务。
- 不修改健康提醒、JSON 工具、二维码生成器组件。
- 不改变已有插件的配置结构、持久化语义或插件库状态模型。
- 不从 `prototypes/` 导入代码。

## 5. 总体架构

保持现有分层：

- `@pwc/plugin-contract`：登记新的内置插件 ID、manifest 和布局约束。
- `@pwc/workbench-core`：如现有新增插件逻辑已基于 manifest 工作，则不为 `AI资讯` 增加特殊分支。
- `apps/desktop`：新增 AI资讯 React 插件组件、AIHot 请求函数、运行期缓存和刷新计时器。
- `apps/desktop/src-tauri`：新增两个固定 AIHot 请求命令，负责设置 `User-Agent` 并绕开前端跨源限制；新增一个受 AIHot host 白名单限制的外链打开命令；不得扩展成通用 HTTP 代理或通用外链打开器。
- 根 `README.md`：只更新开发文档，不作为运行时依赖。

本次不引入新的跨层抽象。AIHot 解码、分组、分页和高亮逻辑放在 `apps/desktop/src/plugins/ai-news/` 内部，保持与插件 UI 接近；只有两个固定端点的网络传输放到 Tauri 命令层；只有插件注册所需的 ID 和 manifest 进入 `plugin-contract`。

## 6. 插件协议与注册

### 6.1 插件 ID

`PluginId` 增加：

```ts
"ai-news"
```

### 6.2 Manifest

`builtInPluginManifests` 增加内置 manifest：

- `id`: `ai-news`
- `name`: `AI资讯`
- `version`: `0.1.0`
- `kind`: `builtin`
- `permissions`: `[]`

布局尺寸在实施时根据现有卡片密度选择一个保守默认值；建议不小于 JSON 工具的默认高度，以容纳列表和 Tab。不得为网络请求添加新的插件权限字段，除非现有平台协议已经把网络访问显式建模为权限。

### 6.3 工作台渲染

`WorkbenchPage` 或现有插件渲染入口增加 `ai-news` 分支，渲染 `AiNewsPlugin`。该分支只能连接新插件，不得改动健康提醒、JSON 工具、二维码生成器分支的行为。

## 7. AIHot API

### 7.1 User-Agent 与请求通道

所有 `/api/public/*` 运行时请求必须由 Tauri 侧固定命令发起，并带可识别的非浏览器 `User-Agent`，例如：

```text
pwc-ai-news/0.1 (+https://aihot.virxact.com/)
```

不得伪装成浏览器 UA，也不得让前端使用浏览器 `fetch` 直连 AIHot。原因是浏览器/WebView 不能可靠设置 `User-Agent`，且 AIHot API 响应不提供前端跨源调用所需的 CORS 许可。

Tauri 网络获取命令只允许覆盖本插件需要的两个固定 API 接口：

- `fetch_aihot_selected_items(since: String, take: u16) -> Result<String, String>`
- `fetch_aihot_hot_topics() -> Result<String, String>`

前端 `aiHotClient` 负责调用上述命令、解析 JSON 并解码为本地模型。

标题打开 AIHot 站内链接时，可以额外使用一个非网络获取命令：

- `open_aihot_url(url: String) -> Result<(), String>`

该命令只能打开 `https://aihot.virxact.com/` host 的 URL；其他 scheme、host 或无法解析的 URL 必须拒绝。它只负责受限外部打开，不得扩展为通用浏览器打开能力。

### 7.2 每日资讯请求

每日资讯使用：

```text
GET https://aihot.virxact.com/api/public/items?mode=selected&since=<since>&take=100
```

- `<since>` 是北京时间昨天 00:00 换算出的 UTC ISO 字符串。
- 响应只使用 `items` 数组。
- 前端把 `publishedAt` 转为 `Asia/Shanghai` 日期，只保留今天和昨天。
- 不使用 `/api/public/daily` 或 `/api/public/daily/{date}`。

### 7.3 热点资讯请求

热点资讯使用：

```text
GET https://aihot.virxact.com/api/public/hot-topics
```

- 响应只使用 `items` 数组。
- 保持 API 返回顺序。
- 不传 `take` 或 `cursor`，因为该端点当前不提供服务端分页语义。

### 7.4 字段解码

请求函数必须把远程 JSON 解码为本地最小模型。每日资讯条目使用：

```ts
type AiNewsItem = {
  id: string;
  source: string;
  title: string;
  summary: string;
  permalink: string;
  publishedAt: string;
  score: number | null;
};
```

热点条目使用：

```ts
type AiHotTopic = {
  id: string;
  source: string;
  title: string;
  summary: string | null;
  permalink: string;
  publishedAt: string | null;
  sourceCount: number;
};
```

如果远程条目缺少标题、出处或站内链接，该条目应被跳过，并保留其他合法条目。若响应整体没有可用 `items` 数组，则视为请求失败。

## 8. 日期、排序与高亮

### 8.1 北京时间日期边界

每日资讯的“今天”和“昨天”固定按 `Asia/Shanghai` 判断，不跟随设备系统时区。

实现可以使用原生 `Intl.DateTimeFormat` 生成北京时间日期键，不新增日期库。

### 8.2 每日资讯分组

- 日期组固定为今天、昨天。
- 组内按 `publishedAt` 时间倒序。
- 某组没有条目时，显示该日期空状态。

### 8.3 `score` TOP2

- 在今天和昨天全部每日资讯条目中，筛选 `score` 为有限数字的条目。
- 按 `score` 从高到低取前 2 条。
- 只有这 2 条的标题加粗。
- 并列时保持当前列表中的相对顺序，不增加额外排序规则。
- 没有有效 `score` 时，不加粗任何标题。

## 9. 刷新与内存缓存

### 9.1 生命周期

`AiNewsPlugin` 只在插件已添加到工作台时挂载；因此刷新计时器应绑定到该组件生命周期或等效的已添加状态。

行为要求：

- 首次挂载时立即刷新每日资讯和热点资讯。
- 每 5 分钟自动刷新每日资讯和热点资讯。
- 点击刷新按钮立即刷新当前 Tab。
- 组件卸载时清理计时器和未完成请求的状态更新路径。
- 应用退出后不刷新。

### 9.2 Tab 数据

可以按 Tab 分别维护内存状态：

```ts
type RemoteState<T> =
  | { status: "idle"; data: null; error: null; refreshing: false }
  | { status: "loading"; data: null; error: null; refreshing: false }
  | { status: "ready"; data: T; error: null; refreshing: boolean }
  | { status: "stale"; data: T; error: string; refreshing: false }
  | { status: "error"; data: null; error: string; refreshing: false };
```

不需要把这个类型导出到共享包。实现也可以采用等价的更简单状态结构，但必须表达首次加载、可用数据、带旧数据的失败、无数据失败和后台刷新中。

### 9.3 自动刷新范围

启动刷新、添加后刷新和 5 分钟自动刷新必须同时刷新每日资讯和热点资讯。每轮自动刷新最多 2 个 API 请求，明显低于 60 req/min/IP 限制。

手动刷新只刷新当前 Tab，避免用户在一个 Tab 内反复操作时产生不必要请求。

### 9.4 并发与过期结果

手动刷新和自动刷新可能重叠。组件必须避免较早请求晚返回时覆盖较新的结果。可使用递增请求序号或 `AbortController`；优先使用浏览器原生能力，不新增依赖。

## 10. UI 行为

### 10.1 结构

插件内容包含：

- 顶部工具行：两个 Tab 和刷新按钮。
- 列表区域：展示当前 Tab 的数据。
- 状态区域：加载、错误、空状态和分页。

Tab 文案固定为：

- `每日资讯`
- `热点资讯`

刷新按钮使用文字或现有图标体系均可，但必须有可访问名称。

### 10.2 每日资讯展示

每条资讯展示：

- `source`
- `title`
- `summary`
- 北京时间

标题是链接，打开 AIHot `permalink`。桌面端通过受白名单限制的 `open_aihot_url` 打开该链接；打开失败时显示简短错误状态。不提供原文 `url` 独立按钮。

### 10.3 热点资讯展示

每条热点展示：

- `source`
- `title`
- `summary`，仅 API 返回时展示
- 北京时间，仅 `publishedAt` 存在时展示
- `sourceCount`

标题是链接，打开 AIHot `permalink`。桌面端通过受白名单限制的 `open_aihot_url` 打开该链接；打开失败时显示简短错误状态。

### 10.4 热点分页

- 每页 10 条。
- 条目总数不超过 10 时不显示分页控件。
- 超过 10 条时显示上一页、下一页和当前页信息。
- 第一页禁用上一页。
- 最后一页禁用下一页。
- 刷新成功后页码回到第 1 页。

### 10.5 状态文案

状态文案使用中文，并保持简短：

- 首次加载：`正在加载 AI资讯...`
- 空结果：`暂无资讯`
- 无缓存失败：`AI资讯加载失败`
- 有缓存失败：`刷新失败，已保留上次结果`

具体错误可以保留为开发者可理解的短文本，但不得暴露长堆栈。

## 11. README 要求

根 `README.md` 必须更新为当前项目入口：

- 项目定位：花生桌面是本地优先的插件化个人工作台；保留 Personal Work Console 作为仓库或历史英文名时不得压过中文产品名。
- 本地启动：
  - `npm install`
  - `npm run dev`
  - `npm run build`
  - `npm run test`
  - Tauri 桌面开发命令，以当前脚本实际可用命令为准。
- 目录结构：
  - `apps/desktop`
  - `packages`
  - `docs/changes`
  - `prototypes`
- 插件清单：
  - 健康提醒
  - JSON 工具
  - 二维码生成器
  - AI资讯
- 明确边界：AI资讯读取 AIHot 公开 API；除此之外不引入账号、云同步、AI API Key 或大模型调用。

## 12. 预计文件影响

### 12.1 文档

- `README.md`
- `docs/README.md`
- `AGENTS.md`
- `docs/changes/0005-ai-news-plugin-and-readme-refresh/README.md`
- `docs/changes/0005-ai-news-plugin-and-readme-refresh/prd/iteration-prd.md`
- `docs/changes/0005-ai-news-plugin-and-readme-refresh/superpowers/specs/ai-news-plugin-and-readme-refresh.md`

### 12.2 插件协议与工作台

- `packages/plugin-contract/src/index.ts`
- `packages/plugin-contract/src/index.test.ts`
- `apps/desktop/src/workbench/WorkbenchPage.tsx`
- `apps/desktop/src/workbench/WorkbenchPage.test.tsx`

### 12.3 新插件

- `apps/desktop/src/plugins/ai-news/AiNewsPlugin.tsx`
- `apps/desktop/src/plugins/ai-news/aiHotClient.ts`
- `apps/desktop/src/plugins/ai-news/aiHotClient.test.ts`
- `apps/desktop/src/plugins/ai-news/AiNewsPlugin.test.tsx`
- `apps/desktop/src/app/app.css`

### 12.4 Tauri 命令

- `apps/desktop/src-tauri/src/lib.rs`
- `apps/desktop/src-tauri/Cargo.toml`
- `apps/desktop/src-tauri/Cargo.lock`

不得修改：

- `apps/desktop/src/plugins/health/*`
- `apps/desktop/src/plugins/json/*`
- `apps/desktop/src/plugins/qr/*`

除非编译器发现由新增共享类型造成的必要测试夹具补齐；即便发生，也不得改变这些插件的产品逻辑。

## 13. 验证计划

### 13.1 单元测试

- AIHot client：
  - 通过 Tauri 传输层调用两个固定端点。
  - 每日资讯响应解码成功。
  - 热点响应解码成功。
  - 缺少 `items` 时返回失败。
  - 缺少必要字段的单条数据被跳过。
  - 非 2xx 响应返回失败。
- Tauri 命令：
  - 构造请求时带正确 `User-Agent`。
  - 网络获取只暴露 `selected items` 和 `hot topics` 两个固定命令。
  - 外链打开只暴露 `open_aihot_url`，并拒绝非 `https://aihot.virxact.com/` host。
- 日期与高亮：
  - 北京时间今天/昨天分组正确。
  - 只加粗 `score` TOP2。
  - 无有效 `score` 时不加粗。
- 组件：
  - 初次挂载显示加载态并请求每日资讯和热点资讯。
  - 点击刷新触发请求。
  - 有缓存时失败显示 stale 状态。
  - 热点超过 10 条显示分页，并支持上一页/下一页。

### 13.2 集成与回归

- 插件库中出现 `AI资讯`。
- 添加插件后工作台渲染 `AI资讯`。
- 未添加插件时，AIHot client 不被调用。
- 健康提醒、JSON 工具、二维码生成器的现有测试继续通过。

### 13.3 页面抽样核对

- 功能校验时，可以访问 `https://aihot.virxact.com/` 页面，抽样核对页面上展示的资讯与 API 返回数据一致。
- 每日资讯至少抽样核对 2 条，核对出处、标题、发布时间和 AIHot 站内链接。
- 热点资讯至少抽样核对 1 条，核对标题、热度来源数和 AIHot 站内链接。
- 页面核对只作为人工或端到端验收手段，不成为运行时代码依赖；应用仍只通过公开 API 获取数据。

### 13.4 命令验证

实施完成后至少运行：

```bash
npm run test
npm run build
```

如果 Tauri 环境可用，再运行桌面开发或构建命令验证 README 中的命令没有误导。

## 14. 对抗性审查清单

- 是否把 AIHot 数据写入了本地状态？如果是，违反范围。
- 是否改动了健康提醒、JSON 工具、二维码生成器组件逻辑？如果是，违反用户明确约束。
- 是否把 `/hot-topics` 写成服务端分页？如果是，违反接口事实。
- 是否用设备本地时区替代 `Asia/Shanghai`？如果是，违反产品口径。
- 是否用 `url` 作为默认跳转而不是 `permalink`？如果是，违反产品口径。
- 是否把应用退出后刷新当成需求？如果是，违反已确认边界。
- 是否把 Tauri 请求命令扩展成了通用 HTTP 代理，或把外链打开命令扩展成通用打开器？如果是，违反范围。
- 是否让前端浏览器 `fetch` 直连 AIHot？如果是，无法满足 `User-Agent` 与 CORS 边界。
