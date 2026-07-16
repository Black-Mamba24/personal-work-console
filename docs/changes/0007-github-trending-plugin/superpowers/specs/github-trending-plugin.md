# GitHub趋势插件技术规格

## 1. 文档状态

- Change ID：`0007-github-trending-plugin`
- 状态：已批准；已实现，2026-07-17 用户验收通过
- 日期：2026-07-16
- 产品参考：[Change 0007 增量产品需求](../../prd/iteration-prd.md)

本文档是 Change 0007 的单一代码实施指导文档。实现不得要求执行者再从历史 PRD 或聊天记录推断本 change 的行为。

## 2. 用户问题

本 change 解决四个明确问题：

1. 用户需要在花生桌面内直接查看 GitHub 周榜和月榜，并看到对应周期新增 star 数。
2. GitHub Trending 简介大多不是中文；README 又可能混入安装、命令和配置内容，需要形成 150 字以内、只描述项目价值的中文简介。
3. 榜单一天内变化有限，启动或重新聚焦时应优先复用当天完整结果，避免重复抓取和重复消耗 DeepSeek token。
4. DeepSeek API Key 是可选配置：配置后生成中文简介，不配置时展示 GitHub 原文；已配置的 Key 由 `GitHub趋势` 独立管理并本地持久化，插件移除后重新添加仍保留。

实现必须同时保护插件隔离：健康提醒、JSON 工具、二维码生成器和 AI资讯的组件逻辑、刷新机制与标题栏操作不得改变。

## 3. 目标与成功标准

### 3.1 目标

- 注册内置插件 `GitHub趋势`，插件 ID 固定为 `github-trending`。
- 在一个一体式分段控件中切换 `周榜` 与 `月榜`，展示 GitHub 页面实际返回的全部条目，不分页。
- 通过受限 Tauri 命令读取 GitHub Trending HTML、空简介或长简介仓库的 README，并打开仓库链接。
- 配置 Key 时使用固定的 DeepSeek V4 模型批量生成中文简介；不配置 Key 时跳过 README 与 DeepSeek，直接展示 GitHub 原文。
- 在插件实例 `config` 中保存 API Key 和最近一次完整日期快照。
- 只在应用启动、插件重新挂载或窗口重新聚焦时检查刷新；当天完整缓存存在时不产生远程请求。
- 在 `GitHub趋势` 卡片标题栏恢复省略号菜单，并在插件内容区提供独立设置表单。

### 3.2 成功标准

- weekly 与 monthly 页面均按页面顺序完整解析，必要字段缺失时不会缓存残缺榜单。
- 每条最终展示 `owner/repository`、正确周期新增 star 数、简介和 GitHub 仓库链接；正常 DeepSeek 结果最多 150 个字符，失败回退的原始 Trending 简介不做硬截断。
- Trending 简介非空且不超过 150 个字符时不请求 README；为空或超过 150 个字符时调用 GitHub README 端点生成短概述。
- 两榜简介在一次 DeepSeek 请求中批量处理，重复仓库只发送一次源文案。
- 任一待处理简介缺少有效中文结果时，本次列表仍可显示回退文案，但不覆盖本地缓存。
- 当天完整缓存命中时，启动、聚焦和 Tab 切换的 GitHub、README、DeepSeek 请求数都为 0。
- 无当天缓存且无 API Key 时仍获取 weekly/monthly，但 README 和 DeepSeek 请求数为 0；完整原文结果缓存一天。
- API Key 新增、删除或更换时使旧缓存失效并立即联网刷新；保存相同 Key 时继续复用当天缓存。
- API Key 输入标记为可选，始终是密码模式，不提供明文显示；完整明文 Key 只存在于插件本地配置和调用 DeepSeek 的内存参数中，连续状态保存不得把它覆盖回旧值。
- 从工作台移除再添加后，API Key、缓存和布局仍保留。
- 不新增前端运行时依赖，不新增通用 HTTP 代理、通用模型配置或全局插件设置框架。

## 4. 非目标

- 不实现手动刷新按钮、周期刷新计时器或系统后台任务。
- 不实现分页、语言筛选、固定 Top N、仓库搜索、收藏、历史榜单或趋势图。
- 不搜索中文互联网，不接入 GitHub 登录或 GitHub Token。
- 不接入 DeepSeek 以外的模型，不暴露 Base URL、模型 ID、thinking 模式或 prompt 配置。
- 不使用 Keychain，不加密本地 API Key；只落实用户批准的本机明文存储边界。
- 不新增通用插件设置注册表、通用密钥管理器或只有一个实现的网络抽象层。
- 不把 GitHub HTML、README 原文、失败结果或部分翻译结果写入持久化状态。
- 不从 `prototypes/` 导入代码。
- 不修改现有四个插件的组件文件。

## 5. 总体架构

保持当前分层，只增加 `GitHub趋势` 所需的最小边界：

- `@pwc/plugin-contract`：新增 `github-trending` ID 和内置 manifest。
- `@pwc/storage`：允许解码 `github-trending` 插件实例；继续把 `config` 作为不透明对象保存，不增加顶层 AppState 字段。
- `@pwc/workbench-core`：复用现有创建、移除与恢复逻辑，不增加 GitHub趋势 特殊状态变换。
- `apps/desktop/src/workbench`：注册插件渲染，持久化该实例的 `config`，并只为该卡片挂载省略号设置菜单。
- `apps/desktop/src/plugins/github-trending`：负责 HTML 解析、README 文本收敛、DeepSeek 结果校验、完整缓存判定、刷新生命周期和插件 UI。
- `apps/desktop/src-tauri/src/github_trending.rs`：提供固定 GitHub/DeepSeek 请求和 GitHub 仓库外链命令；不允许前端传入任意 URL、模型或 prompt。
- `apps/desktop/src/app/app.css`：增加插件列表、设置表单和标题栏菜单的局部样式。

GitHub Trending 没有供本需求直接使用的正式 REST 榜单 API，因此运行时读取其公开 HTML。当前页面已验证每条仓库位于 `article.Box-row`，仓库链接位于 `h2 a`，简介位于可选的 `p.col-9`，周期 star 文案形如 `2,009 stars this week` 或 `33,860 stars this month`。HTML 结构不是稳定 API 合同，解析必须严格失败并拒绝缓存，而不是静默返回残缺或空列表。

README 兜底使用 GitHub 官方 `GET /repos/{owner}/{repo}/readme` 端点并请求 raw 内容；该端点允许对公开仓库匿名读取。DeepSeek 使用官方 OpenAI-compatible `POST https://api.deepseek.com/chat/completions`。

## 6. 插件协议与注册

### 6.1 插件 ID

`PluginId` 增加：

```ts
"github-trending"
```

所有 `Record<PluginId, ...>` 必须同步新增键，禁止通过类型断言掩盖遗漏。

### 6.2 Manifest

`builtInPluginManifests` 增加：

```ts
{
  id: "github-trending",
  name: "GitHub趋势",
  version: "0.1.0",
  kind: "builtin",
  layout: { defaultW: 6, defaultH: 5, minW: 4, minH: 3, maxW: 12, maxH: 8 },
  permissions: [],
}
```

尺寸复用当前同类信息列表插件 AI资讯 的边界。列表区域在卡片内部滚动，因此不根据 GitHub 当天条目数动态改变网格高度。

### 6.3 工作台渲染

`WorkbenchPage` 增加 `github-trending` 分支并渲染 `GitHubTrendingPlugin`。组件接收当前实例的原始 `config` 和配置更新回调；插件组件不得自行读取或写入整个 AppState。

新增摘要信息：

- 标题：manifest 的 `GitHub趋势`
- 副标题：`GitHub 周榜与月榜`
- 卡片 accent：`github-trending`

## 7. 数据模型与本地配置

### 7.1 运行时类型

`apps/desktop/src/plugins/github-trending/githubTrendingClient.ts` 定义并导出：

```ts
export type GithubTrendingPeriod = "weekly" | "monthly";

export type GithubTrendingItem = {
  fullName: string;
  owner: string;
  repository: string;
  url: string;
  periodStars: number;
  summary: string;
};

export type GithubTrendingSnapshot = {
  dateKey: string;
  weekly: GithubTrendingItem[];
  monthly: GithubTrendingItem[];
};

export type GithubTrendingConfig = {
  apiKey: string;
  cache: GithubTrendingSnapshot | null;
};
```

HTML 解析后的 `sourceDescription`、README 原文、DeepSeek 输入和请求状态只存在于插件运行期，不进入持久化类型。

### 7.2 配置编码与解码

插件实例 `config` 的持久化形状固定为：

```json
{
  "apiKey": "test-deepseek-key",
  "cache": {
    "dateKey": "2026-07-15",
    "weekly": [],
    "monthly": []
  }
}
```

`decodeGithubTrendingConfig(value)` 必须在插件边界校验未知输入：

- `apiKey` 只有在类型为 string 时保留，否则回退为空字符串。
- `cache` 必须包含合法 `YYYY-MM-DD` 日期键和两个数组。
- 每个缓存条目必须包含非空 `fullName/owner/repository/url/summary`、非负有限整数 `periodStars`，且 URL 必须是与 owner/repository 一致的 GitHub HTTPS 仓库 URL。中文模式 summary 最多 150 个 Unicode 字符且必须通过第 9.4 节的中文内容占比校验；原文模式允许完整 Trending 简介，但解码上限为 6000 个 Unicode 字符。
- 任一缓存字段非法时忽略整个 cache，不影响可用的 `apiKey`。
- 旧配置 `{}` 解码为 `{ apiKey: "", cache: null }`。

不得把 API Key 复制进 cache 或其他 AppState 字段。

### 7.3 持久化更新

`WorkbenchPage` 增加插件专用配置更新处理：

- 只更新目标 `github-trending` 实例的 `config` 和 `updatedAt`。
- 同步更新 `workspace.updatedAt`。
- 复用现有 `persistState` 保存队列和错误提示。
- 所有工作台状态变换必须从 `appStateRef.current` 的最新快照计算；不能使用事件 handler 闭包中的旧 `appState`。这样配置保存后紧邻发生的布局保存仍会保留完整 API Key。
- 规范化后的 API Key 值发生变化时，插件组件提交 `{ apiKey: nextKey, cache: null }`，使旧缓存失效并立即重建对应的原文或中文缓存；新增、删除和非空 Key 替换使用同一规则。
- 不新增只被调用一次的 `workbench-core` 通用配置 API。

现有 `removePluginFromWorkbench` 不删除实例和 `config`，`addOrRestorePlugin` 恢复同一实例，因此无需迁移或额外恢复逻辑。必须增加回归测试证明 Key、cache 和 `lastLayout` 在移除/恢复后逐字段保留。

## 8. GitHub 数据获取与解析

### 8.1 固定 Tauri 命令

新增三个 GitHub 专用命令：

```rust
fetch_github_trending(period: String) -> Result<String, String>
fetch_github_readme(owner: String, repository: String) -> Result<Option<String>, String>
open_github_repository_url(url: String) -> Result<(), String>
```

约束：

- `fetch_github_trending` 只接受 `weekly` 或 `monthly`，分别构造固定 URL；拒绝其他值。
- 所有 GitHub 请求使用固定 `User-Agent: pwc-github-trending/0.1` 和 15 秒超时；HTTP 客户端必须支持 gzip 响应解压，避免公开 Trending HTML 的未压缩正文超时。
- `fetch_github_readme` 只允许合法 owner 段和 repository 段，然后构造固定 `https://api.github.com/repos/{owner}/{repository}/readme`。
- README 请求设置 `Accept: application/vnd.github.raw+json`。
- README 200 返回 raw 文本；404 返回 `Ok(None)`；403、429、5xx 与网络错误返回短错误。
- `open_github_repository_url` 只允许 `https://github.com/<owner>/<repository>`，不得接受凭据、额外路径段、任意 host、HTTP、query 或 fragment。
- 复用现有系统打开命令 helper，但 helper 的失败文案改为调用方参数；AIHot 继续得到原有失败文案。

这些命令不得演化成 `fetch_url`、`open_url` 或接受任意 header/body 的通用代理。

### 8.2 Trending HTML 解析

前端使用浏览器原生 `DOMParser`，不增加 HTML 解析依赖。`parseGithubTrendingHtml(html, period)` 行为固定为：

1. 以 `text/html` 解析，不把远程 HTML 注入 React DOM。
2. 枚举 `article.Box-row`，保持 DOM 顺序。
3. 从 `h2 a[href]` 读取链接，规范空白后得到 `owner/repository`。
4. URL 必须归一化为 `https://github.com/<owner>/<repository>`，且路径恰好两段。
5. 从可选 `p.col-9` 读取 Trending 简介；空白内容记为 `null`。
6. 在条目文本节点中匹配周期 star 文案：
   - weekly：`<number> stars this week`
   - monthly：`<number> stars this month`
7. 移除千分位逗号后解析 `periodStars`，必须是非负安全整数。
8. 任一 `article.Box-row` 缺少仓库链接或对应周期 star 数时，整个该周期解析失败；不得跳过该条后声称完整。
9. 没有条目时，只有页面存在 GitHub 明确空状态 `.blankslate` 才返回空数组；其他零条目情况视为页面结构变化并失败。

解析输出内部类型额外保留 `sourceDescription: string | null`，但该字段不进入最终缓存。

### 8.3 README 兜底

- 只有配置了非空 API Key 才进入 README 兜底；无 Key 原文模式不得调用 `fetchReadme`。
- `sourceDescription === null` 或规范化后超过 150 个 Unicode 字符的仓库才调用 `fetchReadme`。
- 同一仓库同时出现在周榜和月榜时只请求一次 README。
- README `None` 或规范化后为空是明确的“无可用 README”：原始 Trending 简介非空时继续用完整原简介作为 DeepSeek 输入；原简介为空时最终使用 `暂无简介`。明确缺失不阻止缓存。
- README 403、429、5xx 或网络错误属于兜底未完成：界面仍用 `暂无简介`，但本次整体不可缓存。
- README 文本在发送 DeepSeek 前执行最小收敛：移除 HTML 注释、围栏代码块、纯图片或 Badge 行，规范连续空白，并按 Unicode 字符截取前 6000 个字符。
- 不在本地实现 Markdown 语义摘要器；安装等内容是否进入最终简介由固定 DeepSeek prompt 排除，并由人工验收抽样验证。

GitHub 匿名 REST 请求通常有较低限额，因此 README 只用于空简介和超过 150 字符的长简介，且当天完整缓存命中后不再调用。第一版不增加 GitHub Token 配置。

## 9. DeepSeek 调用

### 9.1 固定模型与显示名称

- UI 显示名称：`DeepSeek V4`
- API model：`deepseek-v4-flash`
- API endpoint：`https://api.deepseek.com/chat/completions`
- `thinking`: `{ "type": "disabled" }`
- `stream`: `false`
- `response_format`: `{ "type": "json_object" }`
- `max_tokens`: `10000`

DeepSeek 官方文档在本 spec 日期列出 `deepseek-v4-flash` 与 `deepseek-v4-pro`，并说明 V4 thinking 默认开启；本任务是短文本翻译与压缩，固定关闭 thinking 以减少延迟和 token。UI 不暴露 `Flash` 后缀，也不允许用户改变 model。

### 9.2 Tauri 命令与输入边界

新增：

```rust
translate_github_summaries(
    api_key: String,
    items: Vec<GithubSummaryInput>,
) -> Result<String, String>
```

`GithubSummaryInput` 使用 camelCase 序列化：

```rust
struct GithubSummaryInput {
    id: String,
    source_kind: String,
    text: String,
}
```

命令必须：

- 拒绝空 API Key、空 id、非法 `sourceKind`、空 text、超过 100 项或单项超过 6000 个 Unicode 字符的输入。
- 固定 endpoint、model、system prompt 和请求参数；前端不能传入 URL、model 或 prompt。
- 使用 `Authorization: Bearer <api_key>`，不得记录 request debug、header、Key 或完整响应。
- 非 2xx 只返回 `DeepSeek 请求失败：HTTP <status>`，不把服务端 body 拼入用户错误。
- 解析 Chat Completions 外层结构，只返回 `choices[0].message.content`；缺失或空 content 视为失败。

若待处理源文案数量为 0，不发送空 DeepSeek 请求；此时“所有待处理简介完成”自然成立。

### 9.3 批量输入与 prompt

周榜与月榜成功取得的所有非空源文案在前端按 `fullName` 去重后一次发送。输入 JSON 形状：

```json
{
  "items": [
    {
      "id": "owner/repository",
      "sourceKind": "trending-description",
      "text": "source text"
    }
  ]
}
```

`sourceKind` 只允许：

- `trending-description`
- `readme`

固定 system prompt 必须要求：

- 返回一个 JSON object，且只包含 `items` 数组。
- 每项只包含原 id 和 `summary`。
- 输出自然中文，最多 150 个字符。
- 只描述项目解决的问题、核心功能、适用场景、技术亮点或差异化能力。
- 明确排除安装、命令、使用教程、API 参数、配置、部署、Docker/npm/pip/brew、Badge、目录、贡献、License、赞助和版本日志。
- 不编造源文案没有提供的事实。

### 9.4 输出校验与回退

前端解析 content 后逐项校验：

- 顶层是 object，`items` 是数组。
- 每个 expected id 恰好出现一次；未知 id、重复 id 或缺失 id 都使整批不可缓存。
- `summary` 必须是规范空白后的非空 string。按 Unicode 字符统计其中的字母和数字后，中日韩统一表意文字至少占 20%；这允许项目名和技术术语保留英文，但拒绝只夹杂零星汉字的大段英文。
- `summary` 按 Unicode 字符计算不得超过 150 个字符；超过时该条无效，禁止截取后作为成功结果。

有效项使用中文 summary。无效或缺失项按来源回退：

- 有原始 Trending 简介：使用规范空白后的完整原始简介，不做字符数截断。
- `readme`：使用 `暂无简介`。

任何 expected id 没有有效中文结果时，`cacheable=false`；有效条目仍正常使用中文结果。

## 10. 刷新流水线与缓存判定

### 10.1 Transport 接口

插件目录内定义测试可注入的最小接口，不进入共享包：

```ts
export type GithubTrendingTransport = {
  fetchTrending(period: GithubTrendingPeriod): Promise<string>;
  fetchReadme(owner: string, repository: string): Promise<string | null>;
  translateSummaries(apiKey: string, items: GithubSummaryInput[]): Promise<unknown>;
  openRepository(url: string): Promise<void>;
};
```

默认实现只包装四个 Tauri 命令。不得增加通用 HTTP method、headers 或 arbitrary URL 字段。

### 10.2 刷新结果

`fetchGithubTrendingRefresh` 返回：

```ts
export type GithubTrendingPeriodResult =
  | { items: GithubTrendingItem[]; error: null }
  | { items: null; error: string };

export type GithubTrendingRefreshResult = {
  dateKey: string;
  weekly: GithubTrendingPeriodResult;
  monthly: GithubTrendingPeriodResult;
  cache: GithubTrendingSnapshot | null;
};
```

流水线顺序：

1. 并发请求 weekly 与 monthly HTML，并分别严格解析。
2. API Key 非空时，对成功周期中空简介或简介超过 150 个 Unicode 字符的仓库按 fullName 去重，并发读取 README；汇总源文案后使用一个 DeepSeek 请求批量处理。
3. API Key 为空时，跳过 README 和 DeepSeek，直接把规范化后的完整 `sourceDescription` 或 `暂无简介` 作为最终 summary。
4. 为每个成功周期生成最终展示列表；失败周期保留 error。
5. 有 Key 时，只有两周期成功、所有 README 兜底明确完成、DeepSeek 批次完整且最终字段全部通过校验时，返回非空 `cache`。
6. 无 Key 时，weekly/monthly 都成功且所有最终原文展示字段完整即可返回非空 `cache`；这是完整原文模式，不是半成品。

任何中间失败都不得抛弃已经成功取得的另一个周期或有效条目。无法形成完整快照时 `cache=null`。

### 10.3 日期与缓存命中

复用与 AI资讯一致的 `Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai" })` 思路生成 `YYYY-MM-DD`，但函数留在当前插件目录，不为一个日期 helper 新增共享包迁移。

缓存命中条件只有：

```ts
config.cache?.dateKey === getShanghaiDateKey(now)
```

命中时两榜直接从 cache 初始化并跳过所有远程调用。缓存不设置小时级 TTL，不比较 GitHub ETag，不在后台刷新。

### 10.4 缓存写入

- `result.cache !== null` 时，通过 `onConfigChange` 保存 `{ apiKey: currentApiKey, cache: result.cache }`。
- `result.cache === null` 时不调用缓存写入，不清空或覆盖原 cache。
- 保存 API Key 时比较当前值与 `trim()` 后的新值；值不变则保留原 cache，值发生新增、删除或替换则清空 cache 并立即刷新。刷新成功后的完整结果可写入当天 cache；失败时保持无当天 cache。
- 只有最新请求序号可以更新 UI 或持久化缓存；较早请求晚返回时必须被丢弃。
- 请求完成前若 API Key 已改变，旧 Key 发起的结果不得写入缓存。

## 11. 组件生命周期与状态

### 11.1 组件 Props

`GitHubTrendingPlugin` 接口固定为：

```ts
type GitHubTrendingPluginProps = {
  config: Record<string, unknown>;
  onConfigChange: (config: GithubTrendingConfig) => void;
  onSettingsClose: () => void;
  settingsOpen: boolean;
  now?: () => Date;
  transport?: GithubTrendingTransport;
};
```

`now` 和 `transport` 只用于测试注入，不暴露为产品配置。

### 11.2 挂载与聚焦

- 组件挂载时先解码 config。
- 当天 cache 命中：直接显示，不刷新。
- 当天 cache 未命中：无论 API Key 是否为空都立即获取 weekly/monthly；有旧 cache 时先显示旧数据。
- API Key 非空时继续 README 与 DeepSeek 中文流程；API Key 为空时跳过二者并形成英文原文缓存。
- 监听 `window.focus` 与 `document.visibilitychange`。只有 `document.visibilityState === "visible"` 且 `document.hasFocus()` 时调用同一个 `maybeRefresh`。
- 同一次聚焦的重复事件、同一 Key 的进行中请求必须合并。
- 规范化后的 API Key 值发生变化后先使当前 cache 失效，再立即调用 `maybeRefresh`；新增、删除和非空 Key 替换均不得命中旧 cache。
- 组件卸载时移除 listener，并用请求序号阻止未完成 Promise 更新状态。

不创建 interval，不监听 Tab 切换触发网络，不提供手动刷新。

### 11.3 远程状态

周榜和月榜分别表达：

- `loading`：无数据，正在刷新。
- `ready`：有当前运行期数据。
- `stale`：有旧 cache，但当前刷新失败或尚缺 API Key。
- `error`：无数据且 GitHub 周期请求失败。

DeepSeek 部分失败不把周期标成 error；周期数据仍是 `ready`，只是不写 cache。

## 12. UI 与交互

工作台继续只允许从 `.plugin-card__drag-zone` 标题区启动拖动。`react-grid-layout` 必须使用能解释现有 `draggableHandle`、`isDraggable`、`isResizable` 和自定义 resize handle 属性的兼容入口；插件内容区及其中的空白区域不得启动拖动。

工作台全局标题栏继续使用 sticky，但 sticky 偏移固定为 `top: 0`。为保持初始视觉位置不变，桌面端把 `.app-shell` 原有 24px 顶部 padding 移到 `.toolbar` 的 `padding-top`；`max-width: 960px` 时同理把 16px 顶部 padding 移入 `.toolbar`。标题栏的不透明背景因此覆盖从滚动视口顶部到标题栏底部的完整区域，网格卡片滚动到该区域时被裁在标题栏下方，不会从标题上方露出。

不得为此引入 JavaScript 滚动监听、额外滚动容器或布局坐标迁移；只调整现有 sticky 偏移和对应 CSS padding。

### 12.1 标题栏省略号菜单

只在 `instance.pluginId === "github-trending"` 时，在锁定按钮和垃圾桶按钮之间渲染 lucide `MoreHorizontal`：

- `aria-label="打开 GitHub趋势 菜单"`
- `title="GitHub趋势 菜单"`
- `aria-haspopup="menu"`
- `aria-expanded` 反映打开状态

菜单使用 `role="menu"`，第一版只有一个 `role="menuitem"` 按钮，内容为 lucide `Settings` + `设置`。点击后关闭菜单并把该实例切换到设置视图。

菜单必须在以下条件关闭：

- 点击 `设置`。
- 焦点移出菜单容器。
- 按 Escape。
- 插件从工作台移除。

不得为其他插件恢复省略号菜单；不得把锁定或移除收进菜单。

### 12.2 榜单视图

结构：

- 顶部工具行：只包含 `周榜` / `月榜` 一体式分段控件，不含刷新按钮。
- 内容区：当前榜单的有序列表及状态文案，内容区独立滚动。

分段控件：

- `aria-label="GitHub趋势榜单"`
- 两个按钮分别通过 `aria-pressed` 表达选中状态。
- 文案固定为 `周榜`、`月榜`。

每条使用紧凑列表分隔线，不嵌套成另一层浮动卡片。内容顺序：

1. 可点击仓库标题 `owner/repository`。
2. lucide `Star` + `本周新增 N stars` 或 `本月新增 N stars`。
3. 简介。

标题使用真实 `<a href>`，点击时 `preventDefault()` 并调用受白名单限制的 `openRepository`，同时保留 `target="_blank"` 与 `rel="noreferrer"`。

### 12.3 设置视图

设置视图替换插件内容区，不使用 dialog 或嵌套卡片。包含：

- lucide `ArrowLeft` 图标按钮，`aria-label` 和 `title` 均为 `返回榜单`。
- 紧凑标题 `设置`。
- 只读模型行：标签 `模型`，值 `DeepSeek V4`。
- `DeepSeek API Key（可选）` label 与 `<input type="password" autoComplete="off">`。
- 输入框附近只显示一句模式说明：`配置后生成中文简介；不配置则显示 GitHub 原文。`
- 输入框下方实时显示 `已输入 N 个字符`，只暴露长度，不暴露 Key 内容。
- lucide `Save` + `保存` 的 submit 按钮。

打开设置时用当前已保存 Key 初始化草稿。返回榜单但未提交时丢弃草稿。提交时 trim 输入：

- 非空：保存新 Key。
- 空：保存空字符串，表示清除 Key。

API Key 不得渲染在普通文本、placeholder、title、aria-label、成功提示或错误提示中；字符数反馈是唯一允许展示的输入派生信息。设置界面不提供眼睛图标或其他明文显示方式。

### 12.4 固定文案

- 设置模式说明：`配置后生成中文简介；不配置则显示 GitHub 原文。`
- 首次加载：`正在加载 GitHub趋势...`
- GitHub 无旧数据失败：`GitHub趋势加载失败`
- 有旧数据刷新失败：`更新失败，已显示上次结果`
- 成功空榜单：`暂无趋势项目`
- 无简介：`暂无简介`

不得显示 `中文简介生成失败`。DeepSeek 失败通过条目回退体现，不增加逐条错误占位。

## 13. 错误处理与安全边界

### 13.1 GitHub

- Trending 非 2xx、超时或解析失败：对应周期 error；已有旧数据时保留旧数据。
- 一边失败不阻止另一边展示，但缓存必须为空。
- README 404/空内容是明确结果；README 临时错误使缓存无效。条目有原始 Trending 简介时完整回退原文，没有原始简介时显示 `暂无简介`。
- 外链校验失败或系统打开失败只设置插件内短错误，不改变榜单或 cache。

### 13.2 DeepSeek

- 401/403、429、5xx、超时、空 content、非法 JSON、缺项、重复项、非中文项都进入回退并禁止缓存。
- 不自动重试。由于没有当天完整缓存，下一次启动或重新聚焦自然重试。
- 不把 DeepSeek response body、reasoning content 或堆栈展示给用户。

### 13.3 API Key

- 明文存储只发生在 `PluginInstance.config.apiKey`，符合用户已接受的本机边界。
- 不使用 `console.log`、Rust `dbg!`、panic 文案、错误串或测试快照输出真实 Key。
- DeepSeek 命令不得把 Key 拼入 URL。
- GitHub 请求不得接收或携带 DeepSeek Key。
- 测试只能使用明显的假 Key，例如 `test-deepseek-key`。

## 14. 迁移与兼容

- 现有 AppState 不需要 schema 版本迁移；新插件尚不存在，旧状态中的 `pluginInstances` 保持原样。
- `packages/storage` 只需在插件 ID 白名单中接受 `github-trending`。
- 新插件首次添加时 `config: {}`，组件解码为默认空配置。
- 不修改已有插件 manifest、布局或 config。
- 根 README 的支持插件列表在实现时增加 `GitHub趋势`，并说明其 GitHub/DeepSeek 网络依赖与本地 API Key 边界。

## 15. 预计文件影响

### 15.1 文档

- `README.md`
- `docs/README.md`
- `AGENTS.md`
- `docs/changes/0007-github-trending-plugin/README.md`
- `docs/changes/0007-github-trending-plugin/prd/iteration-prd.md`
- `docs/changes/0007-github-trending-plugin/superpowers/specs/github-trending-plugin.md`
- `docs/changes/0007-github-trending-plugin/superpowers/plans/github-trending-plugin.md`
- `docs/changes/0007-github-trending-plugin/superpowers/reviews/github-trending-plugin-acceptance.md`（实现验收时创建）

### 15.2 插件协议与存储

- `packages/plugin-contract/src/index.ts`
- `packages/plugin-contract/src/index.test.ts`
- `packages/storage/src/index.ts`
- `packages/storage/src/index.test.ts`

### 15.3 工作台

- `apps/desktop/src/workbench/WorkbenchPage.tsx`
- `apps/desktop/src/workbench/WorkbenchPage.test.tsx`
- `apps/desktop/src/workbench/PluginDrawer.test.tsx`（仅在现有 fixture 因新 manifest 需要补断言时修改）
- `apps/desktop/src/app/app.css`

### 15.4 新插件

- `apps/desktop/src/plugins/github-trending/githubTrendingClient.ts`
- `apps/desktop/src/plugins/github-trending/githubTrendingClient.test.ts`
- `apps/desktop/src/plugins/github-trending/GitHubTrendingPlugin.tsx`
- `apps/desktop/src/plugins/github-trending/GitHubTrendingPlugin.test.tsx`

### 15.5 Tauri

- `apps/desktop/src-tauri/src/github_trending.rs`
- `apps/desktop/src-tauri/src/lib.rs`

现有 `reqwest` 已启用 `rustls` 与 `json`，`serde` 和 `serde_json` 也已存在；不得为本 change 增加 Cargo 或 npm 依赖。

明确不得修改：

- `apps/desktop/src/plugins/health/*`
- `apps/desktop/src/plugins/json/*`
- `apps/desktop/src/plugins/qr/*`
- `apps/desktop/src/plugins/ai-news/*`

## 16. 验证计划

### 16.1 插件协议与存储

- manifest 名称精确为 `GitHub趋势`，尺寸与第 6.2 节一致。
- `getBuiltInPluginManifest("github-trending")` 返回新 manifest。
- storage 能解码带空 config、API Key 和完整 cache 的新插件实例。
- 非法 cache 被插件边界忽略，不导致整个 AppState 无法加载。
- 移除/恢复后 config 和 `lastLayout` 保持不变。

### 16.2 Tauri 单元测试

- weekly/monthly 构造固定 URL，其他 period 被拒绝。
- GitHub 请求带固定 User-Agent，README 请求带 raw Accept。
- 真实联网冒烟测试可在默认跳过模式下验证 Rust 传输层能在 15 秒内完整读取压缩后的 Trending HTML。
- owner/repository 非法字符和路径穿越输入被拒绝。
- README 404 映射为 `None`，429 映射为短错误。
- GitHub 外链只允许恰好两段的 `https://github.com` 仓库 URL。
- DeepSeek 请求固定使用 `deepseek-v4-flash`、JSON output、thinking disabled 和 10000 max tokens。
- DeepSeek Authorization header 使用假 Key；错误输出不含 Key。
- DeepSeek 输入数量、文本长度和 sourceKind 边界生效。

### 16.3 Client 单元测试

- weekly/monthly fixture 保持 DOM 顺序并正确解析千分位 star 数。
- 可选简介为空时得到 `null`，必要字段缺失时整个周期失败。
- 零条目只有明确 `.blankslate` 才是成功空榜单。
- 有不超过 150 个字符的 Trending 简介时 README 请求数为 0；超过 150 个字符时请求 README。
- 无简介仓库按 fullName 去重读取 README；周月重复仓库只请求一次。
- README 代码块、Badge 和 HTML 注释被移除，输入最多 6000 Unicode 字符。
- 两榜源文案去重后只调用一次 DeepSeek。
- DeepSeek 全部有效时生成非空 cache。
- DeepSeek 缺一项、重复项、非法 JSON、非中文或整体失败时使用正确回退且 cache 为 null。
- README 404 可形成 `暂无简介` 并保持 cacheable；README 429 显示 `暂无简介` 但 cache 为 null。
- DeepSeek 输出超过 150 Unicode 字符时视为无效，不直接截断；有原始 Trending 简介时完整回退规范化原文且 cache 为 null。
- 无 Key 时只请求 weekly/monthly，不请求 README 或 DeepSeek；完整原文与 `暂无简介` 结果可以形成当天 cache，长原文不截断。
- `Asia/Shanghai` 日期跨 UTC 边界正确。
- config 解码接受合法 cache，拒绝 URL、star 或日期非法的 cache。

### 16.4 组件测试

- 无 Key、无 cache 时显示加载状态并请求 weekly/monthly；README 和 DeepSeek 请求数为 0，完成后展示英文原文并保存当天 cache。
- 当天 cache 命中时两榜可切换，挂载和 focus 请求数仍为 0。
- 过期 cache + Key 时先显示旧数据并刷新。
- 挂载时无当天 cache 且有 Key，只启动一次周月批量刷新。
- 同一次 `visibilitychange` + `focus` 只启动一次刷新。
- 组件卸载后迟到结果不更新状态。
- 没有手动刷新按钮和 interval。
- 周榜/月榜使用同一分段控件并具有正确 `aria-pressed`。
- 列表展示完整名称、周期 star 文案、简介；点击标题调用白名单外链 transport。
- 设置视图使用可选 password input，模型显示 `DeepSeek V4`，没有明文显示开关，按输入实时显示字符数，并显示两种模式的短文案。
- 未提交返回不保存；保存/清空 Key 分别写入正确配置。
- 保存完整明文 Key 后紧邻触发布局保存，最终持久化状态仍保留完整 Key。
- 新增、删除或更换 API Key 时清除旧 cache 并立即刷新；保存相同 Key 时保留当天 cache。

### 16.5 工作台集成与回归

- 插件库出现 `GitHub趋势`，添加后渲染组件。
- 只有 GitHub趋势 卡片出现省略号；菜单只有 `设置`。
- 菜单可通过设置点击、焦点移出、Escape 和移除插件关闭。
- 设置表单在插件卡片内部，不出现 dialog。
- 配置更新进入现有持久化保存队列。
- 从工作台移除再添加后 Key、cache 和布局仍在。
- 网格使用 `react-grid-layout` 兼容入口，现有标题区 selector 生效，插件内容区不能启动拖动。
- 标题栏内联样式为 `position: sticky; top: 0; z-index: 8`；桌面和窄屏顶部间距分别由标题栏自身的 24px 与 16px padding 承担，`.app-shell` 不再提供顶部 padding。
- 健康提醒、JSON 工具、二维码生成器和 AI资讯现有测试全部通过。

### 16.6 真实网络抽样

- 抽样对照 weekly 与 monthly 页面各至少 2 条，核对顺序、仓库名、周期新增 star 文案和链接。
- 如果当日存在无 Trending 简介条目，验证只为这些仓库调用 README；否则使用测试 fixture 覆盖该分支。
- 使用用户本机配置的 DeepSeek Key 验证一批真实结果为中文、每条不超过 150 字，且 README 来源不含安装等排除内容。
- 验证过程不得把真实 API Key 写入终端输出、review 文档或测试 fixture。

### 16.7 命令验证

实施完成后至少运行：

```bash
npm run test
npm run build
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml
cargo fmt --manifest-path apps/desktop/src-tauri/Cargo.toml -- --check
npm run tauri -- build
```

若真实 DeepSeek Key 不可用，自动化仍必须全部通过，并在验收记录中明确真实翻译端到端尚未验证，不得声称该项完成。

## 17. 对抗性审查清单

- 是否把插件命名写成了 `GitHub 趋势`？如果是，违反已确认命名。
- 是否使用 GitHub Search API、累计 star 数或本地重排代替 Trending 页面周期排名？如果是，改变了产品语义。
- 是否只刷新当前 Tab，导致另一榜缓存不是同一日期快照？如果是，违反缓存定义。
- 是否添加了手动刷新、5 分钟计时器或 Tab 切换请求？如果是，违反刷新规则。
- 是否当天 cache 命中后仍请求 GitHub、README 或 DeepSeek？如果是，违反缓存目标。
- 是否缓存成功的一边或部分翻译？如果是，缓存了半成品。无 Key 时两榜完整的 GitHub 原文缓存属于已批准的完整模式，不在此列。
- 是否因一条翻译缺失而隐藏整个榜单？如果是，违反失败回退。
- 是否把未经处理的 README 安装内容当作失败回退？如果是，违反简介边界。
- 是否对不超过 150 个字符的 Trending 简介仍抓 README？如果是，增加不必要成本。
- 是否把 API Key 写入日志、错误、URL、cache 或其他插件配置？如果是，突破安全边界。
- 是否使用 Keychain 或新增加密层？如果是，超出用户确认的第一版范围。
- 是否把 GitHub/DeepSeek 命令做成任意 URL、model 或 prompt 代理？如果是，过度扩张能力。
- 是否为未来多个模型或插件设置创建通用配置框架？如果是，属于投机式架构。
- 是否为所有插件恢复省略号菜单或把锁定/移除收进去？如果是，破坏已有工作台行为。
- 是否修改了现有四个插件组件？如果是，违反插件隔离。
- 是否把远程 HTML 注入 DOM 或使用 `dangerouslySetInnerHTML`？如果是，引入不必要风险。
- 是否把 zero items 与 selector 失效混为一谈并缓存空榜？如果是，会隐藏解析回归。

## 18. 外部合同参考

- GitHub Trending：`https://github.com/trending?since=weekly`、`https://github.com/trending?since=monthly`
- GitHub README REST 文档：`https://docs.github.com/en/rest/repos/contents#get-a-repository-readme`
- DeepSeek API 快速开始：`https://api-docs.deepseek.com/`
- DeepSeek Chat Completions：`https://api-docs.deepseek.com/api/create-chat-completion/`
- DeepSeek JSON Output：`https://api-docs.deepseek.com/guides/json_mode/`
- DeepSeek thinking 模式：`https://api-docs.deepseek.com/guides/thinking_mode`
