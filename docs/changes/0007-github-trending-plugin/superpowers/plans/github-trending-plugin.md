# GitHub趋势插件实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 新增可查看 GitHub 周榜/月榜、用 DeepSeek 生成中文简介、按北京时间进行完整天级缓存并在插件内部管理 API Key 的内置插件 `GitHub趋势`。

**Architecture:** Tauri 只暴露固定 GitHub Trending、README、DeepSeek 和 GitHub 仓库外链命令；React 插件目录负责 HTML 解析、README 收敛、批量翻译校验、缓存判定与界面状态。API Key 和唯一完整日期快照存入现有 `PluginInstance.config`，工作台继续负责 AppState 持久化。

**Tech Stack:** React 19、TypeScript 7、Vitest、Testing Library、Tauri 2、Rust、reqwest、serde、浏览器原生 `DOMParser`、lucide-react。

## Global Constraints

- 插件名称必须精确为 `GitHub趋势`，插件 ID 固定为 `github-trending`。
- 周榜和月榜固定读取 `https://github.com/trending?since=weekly` 与 `https://github.com/trending?since=monthly`。
- 两榜使用一体式分段控件；按 GitHub 页面实际数量展示，不分页、不筛选语言。
- 每条展示仓库名、当前周期新增 star 数、最多 150 个字符的简介和仓库链接。
- Trending 简介非空时不得请求 README；为空时才读取首选 README。
- 第一版 UI 模型名固定为 `DeepSeek V4`，API model 固定为 `deepseek-v4-flash`，thinking 固定关闭。
- 没有手动刷新按钮、周期计时器、GitHub Token、中文互联网搜索或通用模型配置。
- 启动或重新聚焦只在北京时间当天没有完整缓存时刷新；同一刷新同时处理周榜和月榜。
- 只有两榜、README 兜底和全部待处理简介完整时才缓存；部分结果可以展示但不得缓存或覆盖旧缓存。
- API Key 以明文保存在当前插件实例 `config.apiKey`；不得写入日志、错误、URL、cache 或其他插件配置。
- 只为 GitHub趋势 卡片恢复省略号菜单；其他插件标题栏和现有四个插件组件不得改变。
- 不新增 npm 或 Cargo 依赖，不创建通用 HTTP 代理、通用设置框架或单实现抽象。
- 文档和代码注释使用中文；协议字段、API 名称和错误原文可保留英文。

---

## File Map

| 文件 | 职责 |
| --- | --- |
| `packages/plugin-contract/src/index.ts` | 注册 `github-trending` manifest |
| `packages/storage/src/index.ts` | 允许本地状态解码新插件 ID |
| `apps/desktop/src-tauri/src/github_trending.rs` | 固定 GitHub、README、DeepSeek 与外链命令 |
| `apps/desktop/src-tauri/src/lib.rs` | 注册新命令并复用系统外链 helper |
| `apps/desktop/src/plugins/github-trending/githubTrendingClient.ts` | 类型、config 解码、HTML/README 解析、批量翻译和缓存判定 |
| `apps/desktop/src/plugins/github-trending/GitHubTrendingPlugin.tsx` | 刷新生命周期、榜单与设置界面 |
| `apps/desktop/src/workbench/WorkbenchPage.tsx` | 插件挂载、标题栏菜单和 config 持久化 |
| `apps/desktop/src/app/app.css` | GitHub趋势 与标题栏菜单局部样式 |
| 对应 `*.test.*` | 每一层的失败先行测试 |
| `README.md` 与 Change 0007 review | 当前插件说明和真实验证证据 |

### Task 1: 注册插件并允许持久化新实例

**Files:**
- Modify: `packages/plugin-contract/src/index.test.ts`
- Modify: `packages/plugin-contract/src/index.ts`
- Modify: `packages/storage/src/index.test.ts`
- Modify: `packages/storage/src/index.ts`

**Interfaces:**
- Produces: `PluginId` 新成员 `"github-trending"`。
- Produces: `getBuiltInPluginManifest("github-trending")`。
- Produces: storage 对包含 `github-trending` 与不透明 `config` 的 AppState 解码能力。

- [ ] **Step 1: 先写 plugin-contract 失败测试**

把稳定顺序断言改成五个插件，并新增 manifest 断言：

```ts
it("注册五个内置插件并保留稳定顺序", () => {
  expect(builtInPluginManifests.map((item) => item.id)).toEqual([
    "health-reminder",
    "json-tools",
    "qr-code-generator",
    "ai-news",
    "github-trending",
  ]);
});

it("GitHub趋势声明名称、布局和空本地权限", () => {
  expect(getBuiltInPluginManifest("github-trending")).toMatchObject({
    id: "github-trending",
    name: "GitHub趋势",
    version: "0.1.0",
    kind: "builtin",
    layout: { defaultW: 6, defaultH: 5, minW: 4, minH: 3, maxW: 12, maxH: 8 },
    permissions: [],
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npm run test --workspace @pwc/plugin-contract`
Expected: FAIL，`github-trending` 尚未属于 `PluginId`，manifest 也不存在。

- [ ] **Step 3: 实现最小 manifest**

把 `PluginId` 改为：

```ts
export type PluginId =
  | "health-reminder"
  | "json-tools"
  | "qr-code-generator"
  | "ai-news"
  | "github-trending";
```

在 manifest 数组末尾增加：

```ts
{
  id: "github-trending",
  name: "GitHub趋势",
  version: "0.1.0",
  kind: "builtin",
  layout: { defaultW: 6, defaultH: 5, minW: 4, minH: 3, maxW: 12, maxH: 8 },
  permissions: [],
},
```

- [ ] **Step 4: 先写 storage 失败测试**

```ts
it("读取 GitHub趋势 插件时原样保留本地配置", () => {
  const state = createEmptyAppState("2026-07-15T00:00:00.000Z");
  state.pluginInstances = [{
    instanceId: "github-trending-main",
    pluginId: "github-trending",
    title: "GitHub趋势",
    enabled: true,
    visibleOnWorkbench: false,
    config: {
      apiKey: "test-deepseek-key",
      cache: {
        dateKey: "2026-07-15",
        weekly: [{
          fullName: "owner/repository",
          owner: "owner",
          repository: "repository",
          url: "https://github.com/owner/repository",
          periodStars: 123,
          summary: "中文简介",
        }],
        monthly: [],
      },
    },
    lastLayout: {
      instanceId: "github-trending-main",
      locked: true,
      x: 0,
      y: 0,
      w: 6,
      h: 5,
      minW: 4,
      minH: 3,
      maxW: 12,
      maxH: 8,
    },
    createdAt: "2026-07-15T00:00:00.000Z",
    updatedAt: "2026-07-15T00:00:00.000Z",
  }];

  const decoded = decodeAppState(JSON.stringify(state));

  expect(decoded.pluginInstances[0]).toEqual(state.pluginInstances[0]);
});
```

- [ ] **Step 5: 运行 storage 测试确认失败**

Run: `npm run test --workspace @pwc/storage`
Expected: FAIL，`isPluginInstance` 尚未接受 `github-trending`。

- [ ] **Step 6: 扩展 storage 插件 ID 白名单**

在 `isPluginInstance` 的 `pluginId` 分支中加入：

```ts
value.pluginId === "github-trending"
```

不要解析或重写 `config`；插件边界在后续任务校验其内容。

- [ ] **Step 7: 运行两组测试**

Run:

```bash
npm run test --workspace @pwc/plugin-contract
npm run test --workspace @pwc/storage
```

Expected: 两组 PASS。

- [ ] **Step 8: 提交**

```bash
git add packages/plugin-contract/src/index.ts packages/plugin-contract/src/index.test.ts packages/storage/src/index.ts packages/storage/src/index.test.ts
git commit -m "feat: register github trending plugin"
```

### Task 2: 实现受限 Tauri 网络与外链命令

**Files:**
- Create: `apps/desktop/src-tauri/src/github_trending.rs`
- Modify: `apps/desktop/src-tauri/src/lib.rs`

**Interfaces:**
- Produces: `fetch_github_trending(period: String)`。
- Produces: `fetch_github_readme(owner: String, repository: String)`。
- Produces: `translate_github_summaries(api_key: String, items: Vec<GithubSummaryInput>)`。
- Produces: `open_github_repository_url(url: String)`。
- Consumes: `crate::open_url_with_system_command(url, failure_message)`。

- [ ] **Step 1: 创建 Rust 模块并先写纯函数测试**

```rust
#[test]
fn trending_urls_are_fixed() {
    assert_eq!(
        trending_url("weekly").unwrap().as_str(),
        "https://github.com/trending?since=weekly"
    );
    assert_eq!(
        trending_url("monthly").unwrap().as_str(),
        "https://github.com/trending?since=monthly"
    );
    assert_eq!(trending_url("daily").unwrap_err(), "GitHub Trending 周期无效");
}

#[test]
fn readme_url_rejects_path_injection() {
    assert!(readme_url("openai", "codex").is_ok());
    assert!(readme_url("../openai", "codex").is_err());
    assert!(readme_url("openai", "codex/readme").is_err());
}

#[test]
fn repository_url_allows_exact_github_repo_only() {
    assert!(is_allowed_repository_url("https://github.com/openai/codex"));
    assert!(!is_allowed_repository_url("http://github.com/openai/codex"));
    assert!(!is_allowed_repository_url("https://github.com/openai/codex/issues"));
    assert!(!is_allowed_repository_url("https://github.com/openai/codex?tab=readme"));
    assert!(!is_allowed_repository_url("https://example.com/openai/codex"));
}

#[test]
fn readme_404_is_a_complete_missing_result() {
    assert_eq!(classify_readme_status(StatusCode::NOT_FOUND).unwrap(), false);
    assert_eq!(classify_readme_status(StatusCode::OK).unwrap(), true);
    assert_eq!(
        classify_readme_status(StatusCode::TOO_MANY_REQUESTS).unwrap_err(),
        "GitHub README 请求失败：HTTP 429"
    );
}
```

再增加 request builder 测试，逐项断言：

- GitHub User-Agent 等于 `pwc-github-trending/0.1`。
- README `Accept` 等于 `application/vnd.github.raw+json`。
- DeepSeek URL 等于 `https://api.deepseek.com/chat/completions`。
- body 中 `model` 为 `deepseek-v4-flash`、`thinking.type` 为 `disabled`、`response_format.type` 为 `json_object`、`max_tokens` 为 `10000`。
- Authorization 使用假 Key `test-deepseek-key`，body 和错误文本中都不含该 Key。
- 空 Key、空 items、101 项、6001 字符、非法 `sourceKind` 都被拒绝。

- [ ] **Step 2: 运行 Rust 测试确认失败**

Run: `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml github_trending`
Expected: FAIL，新模块和函数尚不存在。

- [ ] **Step 3: 实现固定常量、输入类型和 URL 校验**

```rust
use reqwest::{
    header::{ACCEPT, USER_AGENT},
    StatusCode, Url,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::time::Duration;

const GITHUB_BASE_URL: &str = "https://github.com";
const GITHUB_API_BASE_URL: &str = "https://api.github.com";
const GITHUB_USER_AGENT: &str = "pwc-github-trending/0.1";
const DEEPSEEK_URL: &str = "https://api.deepseek.com/chat/completions";
const DEEPSEEK_MODEL: &str = "deepseek-v4-flash";
const REQUEST_TIMEOUT_SECS: u64 = 15;
const MAX_SUMMARY_ITEMS: usize = 100;
const MAX_SOURCE_CHARS: usize = 6000;

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct GithubSummaryInput {
    id: String,
    source_kind: String,
    text: String,
}
```

`trending_url` 只匹配 weekly/monthly。owner 只允许 ASCII 字母、数字、`-`；repository 只允许 ASCII 字母、数字、`-`、`_`、`.`，并且两者都不能为空。`readme_url` 使用 `Url::path_segments_mut()` 追加段，禁止字符串拼接接受路径穿越。

- [ ] **Step 4: 实现 GitHub 请求**

```rust
#[tauri::command]
pub(crate) async fn fetch_github_trending(period: String) -> Result<String, String> {
    fetch_github_text(trending_url(&period)?).await
}

#[tauri::command]
pub(crate) async fn fetch_github_readme(
    owner: String,
    repository: String,
) -> Result<Option<String>, String> {
    let client = request_client()?;
    let request = client
        .get(readme_url(&owner, &repository)?)
        .header(USER_AGENT, GITHUB_USER_AGENT)
        .header(ACCEPT, "application/vnd.github.raw+json")
        .build()
        .map_err(|error| error.to_string())?;
    let response = client.execute(request).await.map_err(|error| error.to_string())?;
    if !classify_readme_status(response.status())? {
        return Ok(None);
    }
    response.text().await.map(Some).map_err(|error| error.to_string())
}
```

`fetch_github_text` 对非 2xx 返回 `GitHub Trending 请求失败：HTTP N`，不返回 response body。

- [ ] **Step 5: 实现固定 DeepSeek 请求**

固定 system prompt 写在 Rust 常量中，包含 spec 第 9.3 节的输出形状、中文 150 字和排除项。请求 body 必须由命令内部构造：

```rust
let body = json!({
    "model": DEEPSEEK_MODEL,
    "messages": [
        { "role": "system", "content": DEEPSEEK_SYSTEM_PROMPT },
        { "role": "user", "content": serde_json::to_string(&json!({ "items": items }))
            .map_err(|error| error.to_string())? }
    ],
    "thinking": { "type": "disabled" },
    "response_format": { "type": "json_object" },
    "max_tokens": 10000,
    "stream": false
});
```

命令使用 `.bearer_auth(api_key)`，校验外层 JSON 后只返回首个非空 `choices[0].message.content`。非 2xx 固定返回 `DeepSeek 请求失败：HTTP N`。

- [ ] **Step 6: 实现仓库外链并注册命令**

把 `lib.rs` 的 helper 改为：

```rust
pub(crate) fn open_url_with_system_command(
    url: &str,
    failure_message: &str,
) -> Result<(), String> {
    let status = if cfg!(target_os = "macos") {
        Command::new("open").arg(url).status()
    } else if cfg!(target_os = "linux") {
        Command::new("xdg-open").arg(url).status()
    } else if cfg!(target_os = "windows") {
        Command::new("rundll32")
            .args(["url.dll,FileProtocolHandler", url])
            .status()
    } else {
        return Err("当前平台不支持打开外部链接".to_string());
    }
    .map_err(|error| error.to_string())?;

    if status.success() {
        Ok(())
    } else {
        Err(failure_message.to_string())
    }
}
```

现有 `open_aihot_url` 调用时传 `"打开 AIHot 链接失败"`。新命令校验后传 `"打开 GitHub 仓库失败"`。

在 `lib.rs` 添加 `mod github_trending;`，并把四个新命令加入 `tauri::generate_handler!`。

- [ ] **Step 7: 格式化并运行 Rust 测试**

Run:

```bash
cargo fmt --manifest-path apps/desktop/src-tauri/Cargo.toml
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml
```

Expected: Rust 全部 PASS；Cargo.toml 和 Cargo.lock 无变更。

- [ ] **Step 8: 提交**

```bash
git add apps/desktop/src-tauri/src/github_trending.rs apps/desktop/src-tauri/src/lib.rs
git commit -m "feat: add github trending transport"
```

### Task 3: 实现 config、HTML 与 README 解析

**Files:**
- Create: `apps/desktop/src/plugins/github-trending/githubTrendingClient.test.ts`
- Create: `apps/desktop/src/plugins/github-trending/githubTrendingClient.ts`

**Interfaces:**
- Produces: spec 第 7.1 节四个公开类型。
- Produces: `decodeGithubTrendingConfig`。
- Produces: `getShanghaiDateKey`。
- Produces: `parseGithubTrendingHtml`。
- Produces: `prepareReadmeSource`。
- Produces: `GithubTrendingTransport` 与 `tauriGithubTrendingTransport`。

- [ ] **Step 1: 用真实结构最小 fixture 写 HTML 失败测试**

```ts
const weeklyHtml = [
  "<main>",
  '<article class="Box-row">',
  '<h2><a href="/openai/codex">openai / codex</a></h2>',
  '<p class="col-9">A coding agent.</p>',
  "<span>2,009 stars this week</span>",
  "</article>",
  '<article class="Box-row">',
  '<h2><a href="/owner/no-description">owner / no-description</a></h2>',
  "<span>98 stars this week</span>",
  "</article>",
  "</main>",
].join("");

it("按页面顺序解析 weekly 仓库、简介和周期 star", () => {
  expect(parseGithubTrendingHtml(weeklyHtml, "weekly")).toEqual([
    {
      fullName: "openai/codex",
      owner: "openai",
      repository: "codex",
      url: "https://github.com/openai/codex",
      periodStars: 2009,
      sourceDescription: "A coding agent.",
    },
    {
      fullName: "owner/no-description",
      owner: "owner",
      repository: "no-description",
      url: "https://github.com/owner/no-description",
      periodStars: 98,
      sourceDescription: null,
    },
  ]);
});

it("必要字段缺失时拒绝整个周期", () => {
  const html = '<article class="Box-row"><h2><a href="/openai/codex">codex</a></h2></article>';
  expect(() => parseGithubTrendingHtml(html, "weekly")).toThrow("GitHub Trending 条目不完整");
});

it("只有明确空状态才能返回空数组", () => {
  expect(parseGithubTrendingHtml('<div class="blankslate"></div>', "weekly")).toEqual([]);
  expect(() => parseGithubTrendingHtml("<main></main>", "weekly")).toThrow(
    "GitHub Trending 页面结构无效",
  );
});
```

再写 monthly 与 period 不匹配测试：monthly fixture 使用 `33,860 stars this month`；用 weekly 解析该 fixture 必须失败。

- [ ] **Step 2: 写 README 规范化测试**

```ts
it("移除 README 注释、代码块和 Badge，并限制为 6000 字符", () => {
  const raw = [
    "<!-- hidden -->",
    "![badge](https://img.example/badge.svg)",
    "# Product",
    "Solves a useful problem.",
    "~~~bash",
    "npm install product",
    "~~~",
    "x".repeat(7000),
  ].join("\\n");

  const result = prepareReadmeSource(raw);

  expect(result).toContain("Product");
  expect(result).toContain("Solves a useful problem.");
  expect(result).not.toContain("hidden");
  expect(result).not.toContain("badge.svg");
  expect(result).not.toContain("npm install");
  expect(Array.from(result).length).toBeLessThanOrEqual(6000);
});
```

- [ ] **Step 3: 写 config 与日期测试**

```ts
it("空配置解码为默认值", () => {
  expect(decodeGithubTrendingConfig({})).toEqual({ apiKey: "", cache: null });
});

it("非法 cache 被整体忽略但保留 API Key", () => {
  expect(decodeGithubTrendingConfig({
    apiKey: "test-deepseek-key",
    cache: {
      dateKey: "2026-07-15",
      weekly: [{
        fullName: "openai/codex",
        owner: "openai",
        repository: "codex",
        url: "https://example.com/openai/codex",
        periodStars: 1,
        summary: "中文简介",
      }],
      monthly: [],
    },
  })).toEqual({ apiKey: "test-deepseek-key", cache: null });
});

it("北京时间跨 UTC 日期边界", () => {
  expect(getShanghaiDateKey(new Date("2026-07-14T16:00:00.000Z"))).toBe("2026-07-15");
});
```

合法 cache fixture 必须逐字段解码成功；负 star、非整数 star、空 summary、超过 150 字符、错误 fullName 或非法日期分别使 cache 为 null。

- [ ] **Step 4: 运行 client 测试确认失败**

Run: `npm run test --workspace apps/desktop -- --run src/plugins/github-trending/githubTrendingClient.test.ts`
Expected: FAIL，新模块尚不存在。

- [ ] **Step 5: 实现类型、transport 与文本 helper**

```ts
import { invoke } from "@tauri-apps/api/core";

export const DEEPSEEK_MODEL_LABEL = "DeepSeek V4";
export const NO_SUMMARY = "暂无简介";
const SHANGHAI_TIME_ZONE = "Asia/Shanghai";
const MAX_SUMMARY_CHARS = 150;
const MAX_README_CHARS = 6000;

export type GithubTrendingPeriod = "weekly" | "monthly";
export type GithubSummarySourceKind = "trending-description" | "readme";
export type GithubSummaryInput = {
  id: string;
  sourceKind: GithubSummarySourceKind;
  text: string;
};

function normalizeText(value: string): string {
  return value.replace(/\\s+/g, " ").trim();
}

function takeCharacters(value: string, limit: number): string {
  return Array.from(normalizeText(value)).slice(0, limit).join("");
}
```

实现 spec 第 7.1 节公开类型和 `GithubTrendingTransport`。默认 transport 的四个方法只调用同名 Tauri 命令；`translateSummaries` 对返回的 content 执行 `JSON.parse` 后返回 unknown。

- [ ] **Step 6: 实现严格 HTML 和 config 解码**

`parseGithubTrendingHtml` 必须按 spec 第 8.2 节逐个 `article.Box-row` 校验。star 正则使用 period 固定后缀，不接受累计 star 文案：

```ts
const suffix = period === "weekly" ? "week" : "month";
const starPattern = new RegExp("([\\\\d,]+)\\\\s+stars?\\\\s+this\\\\s+" + suffix, "i");
```

`decodeGithubTrendingConfig` 使用局部 `isRecord` 和逐字段 predicate；不要修改 storage 包来理解 cache 业务结构。

- [ ] **Step 7: 运行 client 测试**

Run: `npm run test --workspace apps/desktop -- --run src/plugins/github-trending/githubTrendingClient.test.ts`
Expected: 当前 Task 3 测试全部 PASS。

- [ ] **Step 8: 提交**

```bash
git add apps/desktop/src/plugins/github-trending/githubTrendingClient.ts apps/desktop/src/plugins/github-trending/githubTrendingClient.test.ts
git commit -m "feat: parse github trending data"
```

### Task 4: 实现批量翻译、回退与完整缓存判定

**Files:**
- Modify: `apps/desktop/src/plugins/github-trending/githubTrendingClient.test.ts`
- Modify: `apps/desktop/src/plugins/github-trending/githubTrendingClient.ts`

**Interfaces:**
- Produces: `GithubTrendingPeriodResult`。
- Produces: `GithubTrendingRefreshResult`。
- Produces: `fetchGithubTrendingRefresh({ apiKey, now, transport })`。

- [ ] **Step 1: 写“简介优先、README 去重、单次翻译”失败测试**

先在 client 测试文件定义 monthly fixture 和默认 transport：

```ts
const monthlyHtml = [
  "<main>",
  '<article class="Box-row">',
  '<h2><a href="/openai/codex">openai / codex</a></h2>',
  '<p class="col-9">A coding agent.</p>',
  "<span>33,860 stars this month</span>",
  "</article>",
  "</main>",
].join("");

function transportFixture(
  overrides: Partial<GithubTrendingTransport> = {},
): GithubTrendingTransport {
  return {
    fetchTrending: vi.fn(async (period) => period === "weekly" ? weeklyHtml : monthlyHtml),
    fetchReadme: vi.fn(async () => "# Project\nUseful README overview."),
    translateSummaries: vi.fn(async (_apiKey, items) => ({
      items: items.map((item) => ({ id: item.id, summary: "提供实用能力的开源项目。" })),
    })),
    openRepository: vi.fn(async () => undefined),
    ...overrides,
  };
}
```

```ts
it("只为缺失简介的仓库读取一次 README，并只批量翻译一次", async () => {
  const fetchReadme = vi.fn(async () => "# Project\\nUseful README overview.");
  const translateSummaries = vi.fn(async (_apiKey: string, items: GithubSummaryInput[]) => ({
    items: items.map((item) => ({
      id: item.id,
      summary: item.id === "openai/codex" ? "面向开发者的编程代理。" : "提供实用能力的开源项目。",
    })),
  }));
  const transport = transportFixture({ fetchReadme, translateSummaries });

  const result = await fetchGithubTrendingRefresh({
    apiKey: "test-deepseek-key",
    now: new Date("2026-07-15T01:00:00.000Z"),
    transport,
  });

  expect(fetchReadme).toHaveBeenCalledTimes(1);
  expect(translateSummaries).toHaveBeenCalledTimes(1);
  expect(translateSummaries.mock.calls[0][1].map((item) => item.id)).toEqual([
    "openai/codex",
    "owner/no-description",
  ]);
  expect(result.cache?.dateKey).toBe("2026-07-15");
});
```

- [ ] **Step 2: 写失败回退与缓存门禁测试**

```ts
it("缺一条翻译时有 Trending 简介的条目回退原文且不缓存", async () => {
  const transport = transportFixture({
    translateSummaries: vi.fn(async () => ({
      items: [{ id: "owner/no-description", summary: "中文 README 概述。" }],
    })),
  });
  const result = await fetchGithubTrendingRefresh({
    apiKey: "test-deepseek-key",
    now: new Date("2026-07-15T01:00:00.000Z"),
    transport,
  });

  expect(result.weekly.items?.[0].summary).toBe("A coding agent.");
  expect(result.cache).toBeNull();
});

it("README 来源翻译缺失时展示暂无简介且不缓存", async () => {
  const transport = transportFixture({
    translateSummaries: vi.fn(async () => ({
      items: [{ id: "openai/codex", summary: "面向开发者的编程代理。" }],
    })),
  });
  const result = await fetchGithubTrendingRefresh({
    apiKey: "test-deepseek-key",
    now: new Date("2026-07-15T01:00:00.000Z"),
    transport,
  });

  expect(result.weekly.items?.[1].summary).toBe("暂无简介");
  expect(result.cache).toBeNull();
});

it("README 404 是完整无简介，README 429 则禁止缓存", async () => {
  const missing = transportFixture({ fetchReadme: vi.fn(async () => null) });
  const limited = transportFixture({
    fetchReadme: vi.fn(async () => {
      throw new Error("GitHub README 请求失败：HTTP 429");
    }),
  });
  const input = {
    apiKey: "test-deepseek-key",
    now: new Date("2026-07-15T01:00:00.000Z"),
  };

  const missingResult = await fetchGithubTrendingRefresh({ ...input, transport: missing });
  const limitedResult = await fetchGithubTrendingRefresh({ ...input, transport: limited });

  expect(missingResult.cache).not.toBeNull();
  expect(limitedResult.weekly.items?.[1].summary).toBe("暂无简介");
  expect(limitedResult.cache).toBeNull();
});
```

再覆盖：DeepSeek throw、非法 object、重复 id、未知 id、无 CJK summary、weekly 失败但 monthly 成功、150 Unicode 字符截断、两榜均无待处理源文案时不调用 DeepSeek。

- [ ] **Step 3: 运行新增测试确认失败**

Run: `npm run test --workspace apps/desktop -- --run src/plugins/github-trending/githubTrendingClient.test.ts`
Expected: FAIL，`fetchGithubTrendingRefresh` 尚不存在。

- [ ] **Step 4: 实现刷新流水线**

```ts
export async function fetchGithubTrendingRefresh({
  apiKey,
  now,
  transport,
}: {
  apiKey: string;
  now: Date;
  transport: GithubTrendingTransport;
}): Promise<GithubTrendingRefreshResult>
```

实现顺序固定为：

1. `Promise.allSettled` 并发 fetch/parse weekly 与 monthly。
2. 从成功周期收集 `sourceDescription === null` 的仓库，按 fullName 去重。
3. `Promise.allSettled` 读取 README；rejected 记 `readmeComplete=false`，但为 UI 继续生成 `暂无简介`。
4. 构造按首次榜单出现顺序排列的 source map；Trending description 优先于 README。
5. sources 非空时调用一次 `translateSummaries`。
6. 校验每个 expected id 恰好一次，summary 非空且含 `/[\u3400-\u9fff]/u`；未知或重复 id 使 `translationComplete=false`。
7. 中文结果和原文都通过 `takeCharacters(value, 150)`。
8. 生成每个成功周期的最终 items。
9. 仅当两周期成功、`readmeComplete`、`translationComplete` 都为 true 时生成 cache。

错误转换只返回短文案：weekly `周榜加载失败`，monthly `月榜加载失败`。DeepSeek 或 README 失败不把成功周期改成 error。

- [ ] **Step 5: 运行 client 测试**

Run: `npm run test --workspace apps/desktop -- --run src/plugins/github-trending/githubTrendingClient.test.ts`
Expected: Task 3 与 Task 4 全部 PASS。

- [ ] **Step 6: 提交**

```bash
git add apps/desktop/src/plugins/github-trending/githubTrendingClient.ts apps/desktop/src/plugins/github-trending/githubTrendingClient.test.ts
git commit -m "feat: build github trending snapshot"
```

### Task 5: 实现榜单、聚焦刷新和插件内设置表单

**Files:**
- Create: `apps/desktop/src/plugins/github-trending/GitHubTrendingPlugin.test.tsx`
- Create: `apps/desktop/src/plugins/github-trending/GitHubTrendingPlugin.tsx`

**Interfaces:**
- Produces: `GitHubTrendingPlugin`，props 与 spec 第 11.1 节一致。
- Consumes: Task 4 client。
- Emits: `onConfigChange(GithubTrendingConfig)`。

- [ ] **Step 1: 写无 Key、当天 cache 和聚焦去重测试**

先在组件测试文件定义本文件自己的完整 fixture：

```tsx
function validConfigFixture({ dateKey }: { dateKey: string }): GithubTrendingConfig {
  return {
    apiKey: "test-deepseek-key",
    cache: {
      dateKey,
      weekly: [{
        fullName: "openai/codex",
        owner: "openai",
        repository: "codex",
        url: "https://github.com/openai/codex",
        periodStars: 2009,
        summary: "面向开发者的编程代理。",
      }],
      monthly: [{
        fullName: "openai/codex",
        owner: "openai",
        repository: "codex",
        url: "https://github.com/openai/codex",
        periodStars: 33860,
        summary: "面向开发者的编程代理。",
      }],
    },
  };
}

function transportFixture(
  overrides: Partial<GithubTrendingTransport> = {},
): GithubTrendingTransport {
  return {
    fetchTrending: vi.fn(async (period) => [
      '<article class="Box-row">',
      '<h2><a href="/openai/codex">openai / codex</a></h2>',
      '<p class="col-9">A coding agent.</p>',
      period === "weekly"
        ? "<span>2,009 stars this week</span>"
        : "<span>33,860 stars this month</span>",
      "</article>",
    ].join("")),
    fetchReadme: vi.fn(async () => null),
    translateSummaries: vi.fn(async (_apiKey, items) => ({
      items: items.map((item) => ({ id: item.id, summary: "面向开发者的编程代理。" })),
    })),
    openRepository: vi.fn(async () => undefined),
    ...overrides,
  };
}

function renderPlugin(overrides: {
  config?: Record<string, unknown>;
  onConfigChange?: (config: GithubTrendingConfig) => void;
  onSettingsClose?: () => void;
  settingsOpen?: boolean;
  transport?: GithubTrendingTransport;
} = {}) {
  return render(
    <GitHubTrendingPlugin
      config={overrides.config ?? {}}
      onConfigChange={overrides.onConfigChange ?? vi.fn()}
      onSettingsClose={overrides.onSettingsClose ?? vi.fn()}
      settingsOpen={overrides.settingsOpen ?? false}
      now={() => new Date("2026-07-15T01:00:00.000Z")}
      transport={overrides.transport ?? transportFixture()}
    />,
  );
}
```

```tsx
it("无 Key 且无 cache 时不请求并显示设置引导", () => {
  const transport = transportFixture();
  render(
    <GitHubTrendingPlugin
      config={{}}
      onConfigChange={vi.fn()}
      onSettingsClose={vi.fn()}
      settingsOpen={false}
      now={() => new Date("2026-07-15T01:00:00.000Z")}
      transport={transport}
    />,
  );

  expect(screen.getByText("请先设置 DeepSeek API Key")).toBeInTheDocument();
  expect(transport.fetchTrending).not.toHaveBeenCalled();
});

it("当天 cache 命中后挂载和 focus 都不请求", () => {
  const transport = transportFixture();
  renderPlugin({
    config: validConfigFixture({ dateKey: "2026-07-15" }),
    transport,
  });

  fireEvent.focus(window);

  expect(screen.getByText("openai/codex")).toBeInTheDocument();
  expect(transport.fetchTrending).not.toHaveBeenCalled();
});
```

为 `document.visibilityState` 与 `document.hasFocus` 提供可控返回值，再测试 `visibilitychange` + `focus` 只触发一次进行中刷新、组件卸载后迟到结果不更新，以及未调用 `setInterval`。

- [ ] **Step 2: 写榜单交互与外链测试**

```tsx
it("用一个分段控件切换周榜和月榜且没有刷新按钮或分页", async () => {
  renderPlugin({ config: validConfigFixture({ dateKey: "2026-07-15" }) });

  const mode = screen.getByLabelText("GitHub趋势榜单");
  const weekly = within(mode).getByRole("button", { name: "周榜" });
  const monthly = within(mode).getByRole("button", { name: "月榜" });

  expect(weekly).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByText("本周新增 2,009 stars")).toBeInTheDocument();
  await userEvent.click(monthly);
  expect(monthly).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByText("本月新增 33,860 stars")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /刷新/ })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /上一页|下一页/ })).not.toBeInTheDocument();
});

it("点击仓库标题使用受限 transport 打开链接", async () => {
  const openRepository = vi.fn(async () => undefined);
  renderPlugin({
    config: validConfigFixture({ dateKey: "2026-07-15" }),
    transport: transportFixture({ openRepository }),
  });

  await userEvent.click(screen.getByRole("link", { name: "openai/codex" }));
  expect(openRepository).toHaveBeenCalledWith("https://github.com/openai/codex");
});
```

- [ ] **Step 3: 写设置表单测试**

```tsx
it("设置视图固定显示模型并使用密码输入", () => {
  renderPlugin({
    config: { apiKey: "test-deepseek-key", cache: null },
    settingsOpen: true,
  });

  expect(screen.getByText("DeepSeek V4")).toBeInTheDocument();
  expect(screen.getByLabelText("DeepSeek API Key")).toHaveAttribute("type", "password");
  expect(screen.queryByRole("button", { name: /显示|隐藏/ })).not.toBeInTheDocument();
});

it("未提交返回不保存，提交空值可以清除 Key", async () => {
  const onConfigChange = vi.fn();
  const onSettingsClose = vi.fn();
  renderPlugin({
    config: { apiKey: "test-deepseek-key", cache: null },
    onConfigChange,
    onSettingsClose,
    settingsOpen: true,
  });

  await userEvent.clear(screen.getByLabelText("DeepSeek API Key"));
  await userEvent.click(screen.getByRole("button", { name: "返回榜单" }));
  expect(onConfigChange).not.toHaveBeenCalled();
  expect(onSettingsClose).toHaveBeenCalledTimes(1);
});
```

另写独立提交测试：清空后点击 `保存` 发出 `{ apiKey: "", cache: null }`；保存非空 Key 后当天无 cache 立即刷新。后续验收修正已统一为 API Key 新增、删除或更换时清空旧 cache，详见 Task 8。

- [ ] **Step 4: 运行组件测试确认失败**

Run: `npm run test --workspace apps/desktop -- --run src/plugins/github-trending/GitHubTrendingPlugin.test.tsx`
Expected: FAIL，组件尚不存在。

- [ ] **Step 5: 实现组件状态和生命周期**

组件内部只保留 `activePeriod`、两榜 remote state、`draftApiKey`、`linkError`、config/onConfigChange refs、最新请求序号和同 Key 进行中 Promise。

`maybeRefresh` 固定检查顺序：

```ts
const current = configRef.current;
const todayKey = getShanghaiDateKey(now());
if (current.cache?.dateKey === todayKey) {
  return;
}
if (!current.apiKey.trim()) {
  return;
}
if (inFlightKeyRef.current === current.apiKey) {
  return;
}
```

请求完成时只有最新序号且 Key 未改变才能更新 UI 和写 cache。`result.cache === null` 时不调用 `onConfigChange`。挂载 listener 的 effect cleanup 必须移除 `focus` 与 `visibilitychange`。

- [ ] **Step 6: 实现榜单和设置视图**

榜单根节点使用 `data-testid="github-trending-plugin"`。列表使用 `ol/li` 与分隔线。标题使用：

```tsx
<a
  href={item.url}
  onClick={(event) => {
    event.preventDefault();
    void handleOpenRepository(item.url);
  }}
  rel="noreferrer"
  target="_blank"
>
  {item.fullName}
</a>
```

设置表单使用 `ArrowLeft`、`Save`，password input 固定 `autoComplete="off"`。保存后调用 `onConfigChange`；只有非空 Key 且无当天 cache 时启动刷新。不要增加 Key 测试 API 调用。

- [ ] **Step 7: 运行组件与 client 测试**

```bash
npm run test --workspace apps/desktop -- --run src/plugins/github-trending/githubTrendingClient.test.ts
npm run test --workspace apps/desktop -- --run src/plugins/github-trending/GitHubTrendingPlugin.test.tsx
```

Expected: 两组 PASS。

- [ ] **Step 8: 提交**

```bash
git add apps/desktop/src/plugins/github-trending/GitHubTrendingPlugin.tsx apps/desktop/src/plugins/github-trending/GitHubTrendingPlugin.test.tsx
git commit -m "feat: add github trending panel"
```

### Task 6: 接入工作台菜单、配置持久化和样式

**Files:**
- Modify: `apps/desktop/src/workbench/WorkbenchPage.test.tsx`
- Modify: `apps/desktop/src/workbench/WorkbenchPage.tsx`
- Modify: `apps/desktop/src/workbench/PluginDrawer.test.tsx`
- Modify: `apps/desktop/src/app/app.css`

**Interfaces:**
- Consumes: `GitHubTrendingPlugin` 和 `GithubTrendingConfig`。
- Produces: 标题栏 `MoreHorizontal -> Settings + 设置` 菜单。
- Produces: 目标插件实例 config 更新并进入现有 save queue。

- [ ] **Step 1: mock 新插件并写注册失败测试**

```tsx
const githubTrendingPropsMock = vi.hoisted(() => vi.fn());

vi.mock("../plugins/github-trending/GitHubTrendingPlugin", () => ({
  GitHubTrendingPlugin: (props: Record<string, unknown>) => {
    githubTrendingPropsMock(props);
    return <div>GitHub趋势测试组件</div>;
  },
}));

async function addPluginByName(name: string) {
  const toolbar = await screen.findByRole("banner");
  await userEvent.click(within(toolbar).getByRole("button", { name: "打开插件库" }));
  await userEvent.click(screen.getByRole("button", { name: `添加 ${name}` }));
  await userEvent.click(screen.getByRole("button", { name: "关闭插件库" }));
}
```

测试插件库可添加、添加后渲染，且 `props.config` 初始为 `{}`。

- [ ] **Step 2: 写菜单隔离和关闭行为测试**

```tsx
it("只有 GitHub趋势 卡片提供单项设置菜单", async () => {
  render(<WorkbenchPage platform={bridge()} />);
  await addPluginByName("JSON 工具");
  await addPluginByName("GitHub趋势");

  expect(screen.queryByRole("button", { name: "打开 JSON 工具 菜单" })).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "打开 GitHub趋势 菜单" }));

  const menu = screen.getByRole("menu");
  expect(within(menu).getAllByRole("menuitem")).toHaveLength(1);
  expect(within(menu).getByRole("menuitem", { name: "设置" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "锁定 GitHub趋势" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "从工作台移除 GitHub趋势" })).toBeInTheDocument();
});
```

把当前“只保留插件库入口和卡片直接操作”测试保留为 JSON 工具没有菜单。分别测试：点击设置关闭 menu 并令 mock props `settingsOpen=true`；Escape 关闭；焦点移出关闭；移除卡片关闭且不残留菜单。

- [ ] **Step 3: 写配置持久化与恢复测试**

从 mock 最近一次 props 取得 `onConfigChange` 并调用：

```tsx
act(() => {
  const props = githubTrendingPropsMock.mock.calls.at(-1)?.[0] as {
    onConfigChange: (config: Record<string, unknown>) => void;
  };
  props.onConfigChange({
    apiKey: "test-deepseek-key",
    cache: { dateKey: "2026-07-15", weekly: [], monthly: [] },
  });
});
```

断言最新保存状态中只有 `github-trending-main.config` 改变。随后点击垃圾桶、从插件库重新添加，断言恢复组件收到同一 config，且 `lastLayout` 与移除前一致。

- [ ] **Step 4: 运行 Workbench 测试确认失败**

Run: `npm run test --workspace apps/desktop -- --run src/workbench/WorkbenchPage.test.tsx`
Expected: FAIL，新插件分支、状态键和菜单尚不存在。

- [ ] **Step 5: 接入 WorkbenchPage**

完成以下最小变更：

- import `MoreHorizontal`、`Settings`、`GitHubTrendingPlugin` 和 `GithubTrendingConfig`。
- `createPluginSummary` 增加 `github-trending` 分支。
- `statuses` 增加 `"github-trending"`。
- 新增 `openPluginMenuInstanceId` 与 `githubTrendingSettingsInstanceId` 两个局部 state。
- `handleRemovePlugin` 在移除目标实例前清理两个 state。
- 新增 `handleGithubTrendingConfigChange(instanceId, config)`，通过现有 `withState` 更新目标实例、`workspace.updatedAt` 和实例 `updatedAt`。
- 只在 GitHub趋势 标题栏 actions 内渲染菜单按钮和 menu。
- 渲染分支传入 `config`、`settingsOpen`、`onSettingsClose`、`onConfigChange`。

配置更新必须检查目标实例 `pluginId === "github-trending"`；找不到目标时返回原 state，避免错误写入其他插件。

- [ ] **Step 6: 添加低 chrome 局部 CSS**

CSS 必须满足：

- `plugin-card--github-trending` 使用与现有中性色不同的绿色 accent，但不铺满单一色调。
- `plugin-card__body--github-trending` 设 `overflow: hidden; padding: 0`。
- 标题栏 menu 以 actions 为定位上下文，宽度只容纳菜单项，`z-index` 高于卡片内容。
- 列表项使用 `border-bottom`，不是卡片套卡片。
- 标题、star meta、简介在窄卡片中 `overflow-wrap: anywhere`，不互相覆盖。
- 内容区域 `overflow: auto`，工具行和设置表单不改变卡片固定布局。
- 分段控件复用 AI资讯/二维码的 28px 高度和 8px 外圆角。
- password input、返回按钮、保存按钮使用现有 input/button tokens。
- `prefers-reduced-motion` 下不增加动画；本插件本身不新增动画。

- [ ] **Step 7: 更新 PluginDrawer 测试 fixture**

现有 `statuses` 是穷举 `Record<PluginId, ...>`，明确增加：

```ts
"github-trending": "not-added",
```

并新增断言：

```ts
expect(screen.getByRole("button", { name: "添加 GitHub趋势" })).toBeInTheDocument();
```

- [ ] **Step 8: 运行工作台和插件测试**

```bash
npm run test --workspace apps/desktop -- --run src/workbench/WorkbenchPage.test.tsx
npm run test --workspace apps/desktop -- --run src/workbench/PluginDrawer.test.tsx
npm run test --workspace apps/desktop -- --run src/plugins/github-trending/GitHubTrendingPlugin.test.tsx
```

Expected: 全部 PASS。

- [ ] **Step 9: 提交**

```bash
git add apps/desktop/src/workbench/WorkbenchPage.tsx apps/desktop/src/workbench/WorkbenchPage.test.tsx apps/desktop/src/workbench/PluginDrawer.test.tsx apps/desktop/src/app/app.css
git commit -m "feat: integrate github trending settings"
```

### Task 7: 更新产品说明并完成对抗性验证

**Files:**
- Modify: `README.md`
- Create after verification: `docs/changes/0007-github-trending-plugin/superpowers/reviews/github-trending-plugin-acceptance.md`
- Modify only after real status changes: `docs/changes/0007-github-trending-plugin/README.md`
- Modify only after real status changes: `docs/README.md`
- Modify only after real status changes: `AGENTS.md`

**Interfaces:**
- Produces: 新开发者可见的插件与数据边界说明。
- Produces: fresh verification 证据和剩余人工风险。

- [ ] **Step 1: 更新根 README**

在内置插件表增加：

```markdown
| GitHub趋势 | 展示 GitHub 周榜与月榜，通过 DeepSeek 生成中文简介，并按北京时间缓存当天完整结果。 |
```

把“数据与边界”改为准确说明：AI资讯仍只读 AIHot 且不持久化远程内容；GitHub趋势 会联网读取 GitHub，并把用户配置的 DeepSeek API Key 与完整天级结果保存在本机插件配置中；产品仍无账号和云同步。

- [ ] **Step 2: 运行 focused tests**

```bash
npm run test --workspace @pwc/plugin-contract
npm run test --workspace @pwc/storage
npm run test --workspace @pwc/workbench-core
npm run test --workspace apps/desktop -- --run src/plugins/github-trending/githubTrendingClient.test.ts
npm run test --workspace apps/desktop -- --run src/plugins/github-trending/GitHubTrendingPlugin.test.tsx
npm run test --workspace apps/desktop -- --run src/workbench/WorkbenchPage.test.tsx
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml github_trending
```

Expected: 每条命令 PASS。

- [ ] **Step 3: 运行完整验证链**

```bash
npm run test
npm run build
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml
cargo fmt --manifest-path apps/desktop/src-tauri/Cargo.toml -- --check
npm run tauri -- build
```

Expected: 所有 workspace 测试、前端 TypeScript/Vite build、Rust 测试、fmt check 和 Tauri release build 全部成功。

- [ ] **Step 4: 进行真实页面抽样**

用实际应用或受限命令读取 weekly/monthly 页面，各核对至少 2 条：

- 页面顺序与插件顺序一致。
- `owner/repository` 一致。
- `stars this week/month` 数字与插件“本周新增/本月新增”一致。
- 标题只打开对应 GitHub 仓库。

若当天没有缺失 Trending 简介的仓库，README 兜底只依赖自动化 fixture 验证，不为制造样本改运行时代码。

- [ ] **Step 5: 使用本机 Key 验证 DeepSeek 边界**

在应用设置表单中输入真实 Key，不在命令行参数、测试 fixture、截图文件名或文档中记录 Key。验证：

- 模型显示 `DeepSeek V4`，输入保持密码模式。
- 真实榜单输出中文且每条不超过 150 字符。
- README 来源简介不含安装、命令、配置、部署、Badge、目录、贡献、许可证、赞助或版本日志。
- 同日重新聚焦不产生 GitHub/DeepSeek 请求。
- 清除 Key 后当天 cache 仍可读；下一天或清除 cache 的测试状态会提示配置 Key。

真实 Key 不可用时，不跳过自动化；在 review 中把“真实翻译端到端”明确标记为未验证风险。

- [ ] **Step 6: 执行对抗性审查**

逐项检查 spec 第 17 节，并额外检查：

- `git diff -- apps/desktop/src/plugins/health apps/desktop/src/plugins/json apps/desktop/src/plugins/qr apps/desktop/src/plugins/ai-news` 必须为空。
- `git diff -- package.json package-lock.json apps/desktop/package.json apps/desktop/src-tauri/Cargo.toml apps/desktop/src-tauri/Cargo.lock` 不得出现新增依赖。
- 搜索 `test-deepseek-key` 之外的 Key 样式，确认没有真实秘密进入 diff。
- 搜索 `setInterval`、`刷新GitHub趋势`、分页文案和通用 URL/model 参数，确认未越界。

- [ ] **Step 7: 写验收记录**

只使用 Step 2 至 Step 6 的实际输出创建 review，记录每条命令的真实通过数量、构建产物、真实网络抽样、是否完成真实 DeepSeek 调用、对抗性审查结果和剩余风险。没有证据的项目必须写“未验证”，不得推测为通过。

Change README、`docs/README.md` 和 `AGENTS.md` 只更新为真实实现状态；在用户最终验收前不得写“用户验收通过”。

- [ ] **Step 8: 提交**

```bash
git add README.md docs/changes/0007-github-trending-plugin/superpowers/reviews/github-trending-plugin-acceptance.md docs/changes/0007-github-trending-plugin/README.md docs/README.md AGENTS.md
git commit -m "docs: record github trending verification"
```

### Task 8: API Key 可选与英文日缓存验收修正

**Files:**
- Modify: `docs/changes/0007-github-trending-plugin/prd/iteration-prd.md`
- Modify: `docs/changes/0007-github-trending-plugin/superpowers/specs/github-trending-plugin.md`
- Modify: `apps/desktop/src/plugins/github-trending/githubTrendingClient.ts`
- Test: `apps/desktop/src/plugins/github-trending/githubTrendingClient.test.ts`
- Modify: `apps/desktop/src/plugins/github-trending/GitHubTrendingPlugin.tsx`
- Test: `apps/desktop/src/plugins/github-trending/GitHubTrendingPlugin.test.tsx`
- Modify after verification: `docs/changes/0007-github-trending-plugin/superpowers/reviews/github-trending-plugin-acceptance.md`

**Interfaces:**
- Consumes: `fetchGithubTrendingRefresh`、`GithubTrendingConfig`、现有天级 `GithubTrendingSnapshot`。
- Produces: 无 Key 的完整 GitHub 原文缓存模式，以及 API Key 新增、删除或更换时的缓存失效行为。

- [x] **Step 1: 更新 PRD 与 spec**

明确无 Key 仍获取 weekly/monthly，跳过 README 与 DeepSeek，使用完整 Trending 原文或 `暂无简介` 并缓存一天；设置文案固定为 `配置后生成中文简介；不配置则显示 GitHub 原文。`。

- [x] **Step 2: 写 Client 红测**

新增测试断言：

```ts
expect(fetchReadme).not.toHaveBeenCalled();
expect(translateSummaries).not.toHaveBeenCalled();
expect(result.weekly.items?.[0].summary).toBe("A coding agent.");
expect(result.cache?.dateKey).toBe("2026-07-15");
```

同时用 151 字原简介证明原文 cache 解码不截断。

- [x] **Step 3: 运行 Client 测试确认失败**

Run: `npm run test --workspace apps/desktop -- --run src/plugins/github-trending/githubTrendingClient.test.ts`

Expected: FAIL，当前空 Key 仍调用翻译且 cache 为 null，缓存解码拒绝长原文。

- [x] **Step 4: 实现无 Key 原文流水线**

在 `fetchGithubTrendingRefresh` 中以 `apiKey.trim()` 判定模式：空 Key 不建立 README target、不调用 `translateSummaries`，直接完成原文列表并允许完整两榜写 cache。`decodeCachedItem` 对 summary 的解码上限改为 6000 个 Unicode 字符，DeepSeek 输出校验仍保持 150 字上限。

- [x] **Step 5: 写组件红测**

覆盖：无 Key 首次加载会请求两榜并保存英文 cache；设置 label 为可选并显示固定短文案；API Key 新增、删除或更换时提交 `cache: null` 并立即刷新。

- [x] **Step 6: 运行组件测试确认失败**

Run: `npm run test --workspace apps/desktop -- --run src/plugins/github-trending/GitHubTrendingPlugin.test.tsx`

Expected: FAIL，当前组件阻止空 Key 刷新、显示配置引导且保留英文 cache。

- [x] **Step 7: 实现组件模式切换**

移除空 Key 刷新门禁和榜单配置提示；无 cache 初始状态统一为 `loading`。设置视图使用 `DeepSeek API Key（可选）` 与固定短文案；规范化后的 API Key 值发生新增、删除或替换时清空 cache 后立即刷新。

- [x] **Step 8: 完整验证与本地部署**

运行桌面端与共享包测试、TypeScript/Vite build、Rust tests、fmt check 和 Tauri release build，使用 `scripts/install-local-macos.sh` 重新安装，并更新验收记录。真实 Key 内容不得出现在命令、输出或文档中。

### Task 9: API Key 变更直连与缓存完整性加固

- [x] **Step 1: API Key 任意变化绕过旧缓存**

增加新增、删除、更换和保存相同 Key 四个边界测试。规范化后的 Key 值变化时先提交 `cache: null` 并立即联网；查询成功后再写当天缓存，失败时保持无当天缓存。

- [x] **Step 2: 修复对抗性审查发现**

用红测复现健康提醒相邻保存回滚 Key、中文模式接受英文 cache、一个汉字冒充中文结果三个问题。健康提醒保存改用 `appStateRef.current`；模型结果与中文 cache 统一要求中日韩统一表意文字占字母/数字字符至少 20%。

- [x] **Step 3: 复核、构建与重新部署**

运行完整桌面端测试、TypeScript、Vite、Rust 与格式检查，复核审查发现，重新构建并安装 macOS release，同时确认 `app-state.json` 安装前后哈希一致。

### Task 10: 工作台标题栏滚动遮挡修复

**Files:**
- Modify: `docs/changes/0007-github-trending-plugin/prd/iteration-prd.md`
- Modify: `docs/changes/0007-github-trending-plugin/superpowers/specs/github-trending-plugin.md`
- Modify: `apps/desktop/src/workbench/WorkbenchPage.tsx`
- Test: `apps/desktop/src/workbench/WorkbenchPage.test.tsx`
- Modify: `apps/desktop/src/app/app.css`
- Modify after verification: `docs/changes/0007-github-trending-plugin/superpowers/reviews/github-trending-plugin-acceptance.md`

- [x] **Step 1: 更新 PRD 与 spec**

明确标题栏 sticky 边界为视口顶部，桌面 24px 与窄屏 16px 的顶部视觉间距移入标题栏不透明背景，且不改变网格布局与持久化。

- [x] **Step 2: 写并运行滚动边界红测**

更新 `工具栏保持 sticky` 测试，断言内联 `top` 为 `0px`；增加 CSS 合同测试，断言 `.app-shell` 顶部 padding 为 0、`.toolbar` 承担桌面和窄屏顶部 padding。现有实现应因 `top: 24px` 和外层顶部 padding 失败。

- [x] **Step 3: 实现最小 CSS/偏移修复**

把 `toolbarStyle.top` 与 `.toolbar top` 改为 0；将 `.app-shell` 的桌面/窄屏顶部 padding 分别移入 `.toolbar`，其他三个方向的 padding 和现有布局保持不变。

- [x] **Step 4: 完整验证与本地部署**

运行定向与完整桌面端测试、TypeScript、Vite 和 Tauri release build，重新安装 `/Applications/花生桌面.app`，确认安装前后 `app-state.json` 哈希一致，并更新验收记录。

## Plan Self-Review

- Spec coverage：插件注册、GitHub/README、DeepSeek、150 字回退、完整缓存、聚焦去重、设置菜单、明文 Key、移除恢复、真实验证均有明确任务。
- Dependency order：Task 1 类型与存储 → Task 2 原生命令 → Task 3 解析 → Task 4 流水线 → Task 5 组件 → Task 6 工作台 → Task 7 验证。
- Type consistency：`github-trending`、`GithubTrendingConfig`、`GithubTrendingSnapshot`、`GithubTrendingTransport` 和四个 Tauri 命令在相邻任务中名称一致。
- Scope：没有新依赖、通用代理、通用设置框架、其他模型或现有插件改造。
- Execution gate：Task 7 只允许根据 fresh evidence 更新验收状态；用户未确认前不得触发 `scripts/close-iteration.sh`。
