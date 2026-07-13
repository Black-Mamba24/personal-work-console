# AI资讯插件与 README 更新技术规格

## 1. 文档状态

- Change ID：`0005-ai-news-plugin-and-readme-refresh`
- 状态：已批准；2026-07-14 实施完成并通过用户验收
- 日期：2026-07-13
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
- 在插件内通过一体式分段控件切换 `每日资讯` 与 `热点资讯`。
- 只在插件已添加到工作台时请求 AIHot API。
- 支持启动刷新、添加后刷新、5 分钟自动刷新和手动刷新。
- 只做运行期内存缓存，不持久化 AIHot 数据。
- 对加载、刷新失败、空结果和字段异常提供可见状态。
- 允许 AI资讯卡片缩小到 3 个网格行，并扩展到 12 列全宽，同时保留已有卡片的当前尺寸和位置。

### 3.2 成功标准

- README 中的命令与当前 `package.json` 脚本一致。
- `AI资讯` 插件可以通过插件库添加到工作台。
- 插件未添加时没有 AIHot 请求和 5 分钟计时器。
- 插件已添加时，启动或添加后立即刷新每日资讯和热点资讯，并每 5 分钟刷新这两组数据。
- 每日资讯按北京时间今天/昨天分组，并把 `score` TOP2 标题加粗。
- 热点资讯读取最近 7 个北京时间自然日的完整精选资讯分页，按 `score` 倒序展示前 10 条。
- `每日资讯` 与 `热点资讯` 使用和二维码插件“生成/解码”一致的一体式分段控件；手动刷新使用刷新图标并保留可访问名称。
- AI资讯布局约束为 `minH=3`、`maxW=12`；已有布局只更新这两个约束，不自动改变 `w`、`h`、`x`、`y` 或锁定状态。
- 请求失败或返回异常时，工作台不崩溃。
- 实现不修改健康提醒、JSON 工具、二维码生成器的组件逻辑。

## 4. 非目标

- 不新增前端运行时依赖、状态管理库、数据库或 RSS 解析器。
- 不新增通用 HTTP 代理、通用请求客户端封装或通用外链打开能力；AIHot 因 `User-Agent` 与 CORS 限制，只允许在 Tauri 侧保留覆盖 selected items 的最小 HTTP 命令，并只为该命令补充必要 Rust HTTP 客户端依赖；标题跳转只允许通过受 AIHot host 白名单限制的打开命令。
- 不新增账号、云同步、AI API Key、大模型调用、插件市场或远程插件包。
- 不持久化或迁移 AIHot 资讯内容，不设计离线缓存或历史归档；第 6.4 节仅允许兼容已有 AI资讯卡片的布局约束元数据。
- 不在应用退出后刷新资讯，不引入系统级后台任务。
- 不修改健康提醒、JSON 工具、二维码生成器组件。
- 不改变已有插件的配置结构、持久化语义或插件库状态模型。
- 不从 `prototypes/` 导入代码。

## 5. 总体架构

保持现有分层：

- `@pwc/plugin-contract`：登记新的内置插件 ID、manifest 和布局约束。
- `@pwc/storage`：读取已有本地状态时，只兼容 AI资讯卡片更新后的最小高度和最大宽度约束。
- `@pwc/workbench-core`：如现有新增插件逻辑已基于 manifest 工作，则不为 `AI资讯` 增加特殊分支。
- `apps/desktop`：新增 AI资讯 React 插件组件、AIHot 请求函数、运行期缓存和刷新计时器。
- `apps/desktop/src-tauri`：保留一个固定 AIHot selected items 请求命令，支持可选 opaque cursor，负责设置 `User-Agent` 并绕开前端跨源限制；保留一个受 AIHot host 白名单限制的外链打开命令；不得扩展成通用 HTTP 代理或通用外链打开器。
- 根 `README.md`：只更新开发文档，不作为运行时依赖。

本次不引入新的跨层抽象。AIHot 解码、分组、游标读取、排序和高亮逻辑放在 `apps/desktop/src/plugins/ai-news/` 内部，保持与插件 UI 接近；只有 selected items 固定端点的网络传输放到 Tauri 命令层；只有插件注册所需的 ID 和 manifest 进入 `plugin-contract`。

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

布局尺寸固定为：

```ts
{ defaultW: 6, defaultH: 5, minW: 4, minH: 3, maxW: 12, maxH: 8 }
```

工作台共 12 列，因此 `maxW=12` 允许卡片扩展到全宽。工作台只支持整数网格行；`minH` 从 4 降到 3 后，实际最小像素高度约从 432px 降到 320px，约减少 26%，不为精确实现 30% 修改全局网格粒度或行高。不得为网络请求添加新的插件权限字段，除非现有平台协议已经把网络访问显式建模为权限。

### 6.3 工作台渲染

`WorkbenchPage` 或现有插件渲染入口增加 `ai-news` 分支，渲染 `AiNewsPlugin`。该分支只能连接新插件，不得改动健康提醒、JSON 工具、二维码生成器分支的行为。

### 6.4 已有布局约束兼容

本地状态同时在顶层 `layout` 和插件实例 `lastLayout` 中保存尺寸约束。只修改 manifest 会导致已存在的 AI资讯卡片继续使用旧的 `minH=4`、`maxW=8`，因此 `@pwc/storage` 在解码已有状态时必须：

- 通过插件实例确认 `instanceId` 对应的 `pluginId` 是 `ai-news`。
- 对顶层可见布局和该实例的 `lastLayout`，只把 `minH` 更新为 3、`maxW` 更新为 12。
- 保留 `w`、`h`、`x`、`y`、`locked`、`minW` 和 `maxH` 原值。
- 不修改其他插件的布局或约束。
- 不要求仅因本次兼容立即写回状态文件；后续正常布局保存会自然持久化新约束，未保存前每次读取仍会得到正确边界。

新添加的 AI资讯卡片直接使用 manifest 中的新约束，不需要额外分支。

## 7. AIHot API

### 7.1 User-Agent 与请求通道

所有 `/api/public/*` 运行时请求必须由 Tauri 侧固定命令发起，并带可识别的非浏览器 `User-Agent`，例如：

```text
pwc-ai-news/0.1 (+https://aihot.virxact.com/)
```

不得伪装成浏览器 UA，也不得让前端使用浏览器 `fetch` 直连 AIHot。原因是浏览器/WebView 不能可靠设置 `User-Agent`，且 AIHot API 响应不提供前端跨源调用所需的 CORS 许可。

Tauri 网络获取命令只允许覆盖本插件需要的 selected items 固定 API 接口：

- `fetch_aihot_selected_items(since: String, take: u16, cursor: Option<String>) -> Result<String, String>`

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

2026-07-13 实测：

```text
GET https://aihot.virxact.com/api/public/hot-topics
```

- 返回 `count: 0` 和空 `items`，因此热点资讯不再依赖该端点。
- 热点资讯改用 selected items：

```text
GET https://aihot.virxact.com/api/public/items?mode=selected&since=<since>&take=100&cursor=<optional>
```

- `<since>` 为北京时间今天及之前 6 个自然日中最早一天 00:00 换算出的 UTC ISO 字符串。
- 从首屏开始串行请求；当 `hasNext=true` 时，把 `nextCursor` 原样传给下一页，直到 `hasNext=false`。
- 每页响应的 `hasNext` 必须存在且严格为布尔值；字段缺失或类型错误时视为响应失败，不能把异常值当成 `false` 后返回不完整排名。
- `hasNext=true` 但 `nextCursor` 缺失或为空时，视为响应失败，不能返回不完整排名。
- 同一次刷新中再次收到已使用过的 `nextCursor` 时，视为响应失败，避免无限翻页。
- 读取全部页面后，只保留有限数字 `score`，按 `score` 倒序稳定排序并取前 10 条；并列时保持 API 原有相对顺序。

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

每日与热点条目共用 `AiNewsItem`。如果远程条目缺少标题、出处、合法发布时间或站内链接，该条目应被跳过，并保留其他合法条目。若响应整体没有可用 `items` 数组，则视为请求失败。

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

### 8.4 热点 `score` TOP10

- 时间窗口固定为北京时间今天和之前 6 个自然日，共 7 个自然日。
- selected items 接口按发布时间倒序，不是按 `score` 排序，因此必须读完窗口内全部 cursor 页面后再排名。
- 只允许有限数字 `score` 参与排名。
- 按 `score` 从高到低取前 10 条；并列时保持接口原有相对顺序。
- 有效条目不足 10 条时展示实际数量；没有有效条目时展示空状态。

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

启动刷新、添加后刷新和 5 分钟自动刷新必须同时刷新每日资讯和热点资讯。热点刷新按 cursor 串行读取完整窗口，禁止并行翻页；5 分钟刷新间隔必须保持不变，使请求节奏显著低于 60 req/min/IP 限制。

手动刷新只刷新当前 Tab，避免用户在一个 Tab 内反复操作时产生不必要请求。

### 9.4 并发与过期结果

手动刷新和自动刷新可能重叠。组件必须避免较早请求晚返回时覆盖较新的结果。可使用递增请求序号或 `AbortController`；优先使用浏览器原生能力，不新增依赖。

## 10. UI 行为

### 10.1 结构

插件内容包含：

- 顶部工具行：一个包含两个选项的分段控件和刷新图标按钮。
- 列表区域：展示当前 Tab 的数据。
- 状态区域：加载、错误和空状态。

Tab 文案固定为：

- `每日资讯`
- `热点资讯`

两个选项必须位于同一个一体式分段控件中，视觉与二维码插件的“生成/解码”控件一致，并通过 `aria-pressed` 表达当前项。

刷新按钮只显示 lucide `RefreshCw` 图标，同时设置 `aria-label="刷新AI资讯"` 和同名 `title`。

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
- 北京时间

标题是链接，打开 AIHot `permalink`。桌面端通过受白名单限制的 `open_aihot_url` 打开该链接；打开失败时显示简短错误状态。

### 10.4 热点数量

- 热点计算结果固定最多 10 条。
- 不显示上一页、下一页或页码。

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
- `packages/storage/src/index.ts`
- `packages/storage/src/index.test.ts`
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
  - 通过 Tauri 传输层调用 selected items 固定端点。
  - 每日资讯响应解码成功。
  - 热点按 cursor 读取到 `hasNext=false`，按 `score` 倒序只返回前 10 条。
  - `hasNext` 缺失或不是布尔值时返回失败。
  - `hasNext=true` 但缺少 `nextCursor` 时返回失败。
  - 重复 `nextCursor` 时返回失败，不继续请求。
  - 缺少 `items` 时返回失败。
  - 缺少必要字段的单条数据被跳过。
  - 非 2xx 响应返回失败。
- Tauri 命令：
  - 构造请求时带正确 `User-Agent`。
  - selected items 命令原样透传可选 cursor。
  - 不再注册当前返回空数据的 `hot topics` 命令。
  - 外链打开只暴露 `open_aihot_url`，并拒绝非 `https://aihot.virxact.com/` host。
- 日期与高亮：
  - 北京时间今天/昨天分组正确。
  - 只加粗 `score` TOP2。
  - 无有效 `score` 时不加粗。
- 组件：
  - 初次挂载显示加载态并请求每日资讯和热点资讯。
  - 点击刷新触发请求。
  - 有缓存时失败显示 stale 状态。
  - 每日/热点使用一个分段控件切换。
  - 刷新按钮只显示图标并保留可访问名称。
  - 热点最多展示 10 条且不显示分页。
- 插件协议与状态读取：
  - AI资讯 manifest 使用 `minH=3`、`maxW=12`，其余布局值不变。
  - 读取旧 AI资讯布局时，只同步顶层布局和 `lastLayout` 的 `minH/maxW`，保留当前尺寸、位置与锁定状态。
  - 同一状态中的其他插件布局逐字段保持不变。

### 13.2 集成与回归

- 插件库中出现 `AI资讯`。
- 添加插件后工作台渲染 `AI资讯`。
- 未添加插件时，AIHot client 不被调用。
- 健康提醒、JSON 工具、二维码生成器的现有测试继续通过。

### 13.3 页面抽样核对

- 功能校验时，可以访问 `https://aihot.virxact.com/` 页面，抽样核对页面上展示的资讯与 API 返回数据一致。
- 每日资讯至少抽样核对 2 条，核对出处、标题、发布时间和 AIHot 站内链接。
- 热点资讯核对最近 7 天 selected items 全量分页的 `score` 排名，至少抽样核对 1 条标题、分数、发布时间和 AIHot 站内链接。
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
- 是否仍依赖当前返回空结果的 `/hot-topics`？如果是，违反已确认的数据事实。
- 是否只读取 selected items 首 100 条就计算热点？如果是，会遗漏后续 cursor 页面中的高分条目。
- 是否把缺失或非法类型的 `hasNext` 当成 `false`？如果是，会静默返回不完整热点排名。
- 是否保留了热点上一页/下一页？如果是，违反固定 Top10 结果。
- 是否只更新 manifest 而遗漏已有本地布局中的旧约束？如果是，当前验收卡片仍无法调整到新边界。
- 是否自动修改已有 AI资讯卡片的当前宽高、位置或锁定状态？如果是，违反已批准的“只放开调整范围”。
- 是否修改全局网格或其他插件约束来实现尺寸变化？如果是，扩大了范围并违反插件隔离要求。
- 是否用设备本地时区替代 `Asia/Shanghai`？如果是，违反产品口径。
- 是否用 `url` 作为默认跳转而不是 `permalink`？如果是，违反产品口径。
- 是否把应用退出后刷新当成需求？如果是，违反已确认边界。
- 是否把 Tauri 请求命令扩展成了通用 HTTP 代理，或把外链打开命令扩展成通用打开器？如果是，违反范围。
- 是否让前端浏览器 `fetch` 直连 AIHot？如果是，无法满足 `User-Agent` 与 CORS 边界。
