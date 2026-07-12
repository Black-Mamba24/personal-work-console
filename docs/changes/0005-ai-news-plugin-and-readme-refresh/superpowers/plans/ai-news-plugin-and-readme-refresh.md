# AI资讯插件与 README 更新 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在不改变既有三个插件行为的前提下，新增内置 `AI资讯` 插件，并把根 `README.md` 更新为当前桌面应用的本地启动与插件说明入口。

**Architecture:** 插件注册只进入 `@pwc/plugin-contract`；AIHot 网络请求只通过 Tauri 侧两个固定命令完成，前端插件只负责调用传输层、解码、分组、分页和展示。AIHot 数据只保存在 `AiNewsPlugin` 组件运行期内存中，不写入 `AppState`。

**Tech Stack:** TypeScript、React 19、Vitest、Testing Library、Tauri 2、Rust、reqwest、原生 `Intl.DateTimeFormat`。

## Global Constraints

- Change ID：`0005-ai-news-plugin-and-readme-refresh`。
- 插件名称必须是 `AI资讯`，不能写成 `AI 资讯`。
- 插件 ID 使用 `ai-news`。
- 不修改 `apps/desktop/src/plugins/health/*`、`apps/desktop/src/plugins/json/*`、`apps/desktop/src/plugins/qr/*` 的组件逻辑。
- 不从 `prototypes/` 导入代码。
- 不持久化 AIHot 数据，不新增迁移，不写入 `AppState`。
- 插件未添加到工作台时不挂载 `AiNewsPlugin`，因此不请求 AIHot，也不创建 5 分钟刷新计时器。
- 启动刷新、添加后刷新和 5 分钟自动刷新必须同时刷新每日资讯和热点资讯。
- 手动刷新只刷新当前 Tab。
- 每日资讯只使用 `/api/public/items?mode=selected&since=<since>&take=100`，不使用 `/daily`。
- 热点资讯只使用 `/api/public/hot-topics`，不传 `take` 或 `cursor`。
- AIHot 运行时请求必须由 Tauri 侧固定命令发起，并带 `pwc-ai-news/0.1 (+https://aihot.virxact.com/)`。
- 前端不得用浏览器 `fetch` 直连 AIHot。
- 热点资讯只做本地分页，每页 10 条。
- 根 `README.md` 使用中文介绍花生桌面、本地启动、测试、构建、目录结构和四个内置插件。

---

## File Structure

- `packages/plugin-contract/src/index.ts`：增加 `PluginId` 的 `ai-news` 和 `builtInPluginManifests` manifest。
- `packages/plugin-contract/src/index.test.ts`：更新内置插件注册测试，覆盖 `AI资讯` 名称、布局和空权限。
- `apps/desktop/src-tauri/Cargo.toml`：把 `reqwest` 作为直接依赖，供两个固定 AIHot 命令使用。
- `apps/desktop/src-tauri/Cargo.lock`：由 `cargo test` 更新锁文件中的根包依赖关系。
- `apps/desktop/src-tauri/src/lib.rs`：增加 AIHot URL 构造、`User-Agent` 请求构造、HTTP 状态映射和两个 Tauri 命令。
- `apps/desktop/src/plugins/ai-news/aiHotClient.ts`：前端 AIHot 传输调用、JSON 解码、北京时间日期窗口、每日分组和 TOP2 高亮数据。
- `apps/desktop/src/plugins/ai-news/aiHotClient.test.ts`：覆盖 Tauri 命令调用、字段解码、日期窗口、跳过异常条目、缺少 `items` 失败和 TOP2 计算。
- `apps/desktop/src/plugins/ai-news/AiNewsPlugin.tsx`：React 插件 UI、Tab、运行期状态、自动刷新、手动刷新、热点分页和 stale 状态。
- `apps/desktop/src/plugins/ai-news/AiNewsPlugin.test.tsx`：覆盖首次刷新、5 分钟刷新、手动刷新当前 Tab、stale 状态、标题加粗和热点分页。
- `apps/desktop/src/workbench/WorkbenchPage.tsx`：仅增加 `ai-news` 的 summary、状态和渲染分支。
- `apps/desktop/src/workbench/WorkbenchPage.test.tsx`：mock `AiNewsPlugin`，验证插件库出现 `AI资讯`、未添加不挂载、添加后挂载。
- `apps/desktop/src/app/app.css`：只追加 `AI资讯` 相关样式类。
- `README.md`：重写为当前项目启动与插件说明。

## Task 1: 注册 AI资讯 内置插件

**Files:**
- Modify: `packages/plugin-contract/src/index.ts`
- Modify: `packages/plugin-contract/src/index.test.ts`

**Interfaces:**
- Consumes: 现有 `PluginManifest`、`builtInPluginManifests`、`getBuiltInPluginManifest(pluginId: PluginId)`。
- Produces: `PluginId` 新增 `"ai-news"`；manifest `{ id: "ai-news", name: "AI资讯", permissions: [] }`；后续工作台和抽屉依赖这个 ID。

- [ ] **Step 1: Write the failing test**

Replace `packages/plugin-contract/src/index.test.ts` with this focused test set:

```ts
import { describe, expect, it } from "vitest";
import { builtInPluginManifests, getBuiltInPluginManifest } from "./index";

describe("builtInPluginManifests", () => {
  it("注册四个内置插件并保留稳定顺序", () => {
    expect(builtInPluginManifests.map((item) => item.id)).toEqual([
      "health-reminder",
      "json-tools",
      "qr-code-generator",
      "ai-news",
    ]);
  });

  it("JSON 工具声明 clipboard:write 权限", () => {
    expect(getBuiltInPluginManifest("json-tools").permissions).toEqual(["clipboard:write"]);
  });

  it("二维码生成器声明用户选择文件和剪贴板权限", () => {
    expect(getBuiltInPluginManifest("qr-code-generator").permissions).toEqual([
      "file:read:user-selected",
      "clipboard:write",
    ]);
  });

  it("AI资讯声明名称、布局和空本地权限", () => {
    expect(getBuiltInPluginManifest("ai-news")).toMatchObject({
      id: "ai-news",
      name: "AI资讯",
      version: "0.1.0",
      kind: "builtin",
      layout: { defaultW: 6, defaultH: 5, minW: 4, minH: 4, maxW: 8, maxH: 8 },
      permissions: [],
    });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run:

```bash
npm run test --workspace @pwc/plugin-contract
```

Expected: FAIL with TypeScript/Vitest output showing `"ai-news"` is not assignable to `PluginId` or the expected manifest list has an extra `"ai-news"`.

- [ ] **Step 3: Write minimal implementation**

In `packages/plugin-contract/src/index.ts`, change `PluginId` and append the manifest:

```ts
export type PluginId = "health-reminder" | "json-tools" | "qr-code-generator" | "ai-news";
```

Append this object after the QR manifest:

```ts
  {
    id: "ai-news",
    name: "AI资讯",
    version: "0.1.0",
    kind: "builtin",
    layout: { defaultW: 6, defaultH: 5, minW: 4, minH: 4, maxW: 8, maxH: 8 },
    permissions: [],
  },
```

- [ ] **Step 4: Run test to verify it passes**

Run:

```bash
npm run test --workspace @pwc/plugin-contract
```

Expected: PASS for `packages/plugin-contract/src/index.test.ts`.

- [ ] **Step 5: Commit**

```bash
git add packages/plugin-contract/src/index.ts packages/plugin-contract/src/index.test.ts
git commit -m "feat: register ai news plugin manifest"
```

## Task 2: 增加 Tauri 侧固定 AIHot 请求命令

**Files:**
- Modify: `apps/desktop/src-tauri/Cargo.toml`
- Modify: `apps/desktop/src-tauri/Cargo.lock`
- Modify: `apps/desktop/src-tauri/src/lib.rs`

**Interfaces:**
- Consumes: Tauri `invoke_handler`。
- Produces:
  - `fetch_aihot_selected_items(since: String, take: u16) -> Result<String, String>`
  - `fetch_aihot_hot_topics() -> Result<String, String>`
  - 两个命令只返回 AIHot 原始 JSON 字符串，前端负责解析和解码。

- [ ] **Step 1: Write failing Rust helper tests**

Add these tests inside the existing `#[cfg(test)] mod tests` in `apps/desktop/src-tauri/src/lib.rs`:

```rust
    #[test]
    fn selected_items_url_contains_fixed_mode_since_and_take() {
        let url = selected_items_url("2026-07-10T16:00:00.000Z", 100)
            .expect("应构造 selected items URL");

        assert_eq!(url.as_str(), "https://aihot.virxact.com/api/public/items?mode=selected&since=2026-07-10T16%3A00%3A00.000Z&take=100");
    }

    #[test]
    fn selected_items_url_rejects_zero_take() {
        let error = selected_items_url("2026-07-10T16:00:00.000Z", 0)
            .expect_err("take 为 0 时应失败");

        assert_eq!(error, "AIHot take 必须在 1 到 100 之间");
    }

    #[test]
    fn aihot_request_uses_declared_user_agent() {
        let client = reqwest::Client::new();
        let url = reqwest::Url::parse("https://aihot.virxact.com/api/public/hot-topics")
            .expect("测试 URL 应合法");
        let request = aihot_get_request(&client, url).expect("应构造请求");

        assert_eq!(
            request.headers().get(reqwest::header::USER_AGENT).and_then(|value| value.to_str().ok()),
            Some(AIHOT_USER_AGENT)
        );
    }

    #[test]
    fn non_success_status_maps_to_short_error() {
        let error = ensure_aihot_success(reqwest::StatusCode::TOO_MANY_REQUESTS)
            .expect_err("429 应被映射为错误");

        assert_eq!(error, "AIHot 请求失败：HTTP 429");
    }
```

- [ ] **Step 2: Run test to verify it fails**

Run:

```bash
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml selected_items_url --lib
```

Expected: FAIL because `selected_items_url` and `reqwest` are not defined for this crate yet.

- [ ] **Step 3: Add the Rust HTTP dependency**

In `apps/desktop/src-tauri/Cargo.toml`, add `reqwest` under `[dependencies]`:

```toml
reqwest = { version = "0.13", default-features = false, features = ["rustls-tls", "json"] }
```

- [ ] **Step 4: Implement fixed AIHot helpers and commands**

In `apps/desktop/src-tauri/src/lib.rs`, add imports near the top:

```rust
use reqwest::{header::USER_AGENT, StatusCode, Url};
```

Add these helpers before the existing `#[tauri::command]` functions:

```rust
const AIHOT_BASE_URL: &str = "https://aihot.virxact.com";
const AIHOT_USER_AGENT: &str = "pwc-ai-news/0.1 (+https://aihot.virxact.com/)";

fn selected_items_url(since: &str, take: u16) -> Result<Url, String> {
    if take == 0 || take > 100 {
        return Err("AIHot take 必须在 1 到 100 之间".to_string());
    }

    let mut url = Url::parse(&format!("{AIHOT_BASE_URL}/api/public/items"))
        .map_err(|error| error.to_string())?;
    url.query_pairs_mut()
        .append_pair("mode", "selected")
        .append_pair("since", since)
        .append_pair("take", &take.to_string());
    Ok(url)
}

fn hot_topics_url() -> Result<Url, String> {
    Url::parse(&format!("{AIHOT_BASE_URL}/api/public/hot-topics"))
        .map_err(|error| error.to_string())
}

fn aihot_get_request(client: &reqwest::Client, url: Url) -> Result<reqwest::Request, String> {
    client
        .get(url)
        .header(USER_AGENT, AIHOT_USER_AGENT)
        .build()
        .map_err(|error| error.to_string())
}

fn ensure_aihot_success(status: StatusCode) -> Result<(), String> {
    if status.is_success() {
        return Ok(());
    }

    Err(format!("AIHot 请求失败：HTTP {}", status.as_u16()))
}

async fn fetch_aihot_url(url: Url) -> Result<String, String> {
    let client = reqwest::Client::new();
    let request = aihot_get_request(&client, url)?;
    let response = client.execute(request).await.map_err(|error| error.to_string())?;
    ensure_aihot_success(response.status())?;
    response.text().await.map_err(|error| error.to_string())
}
```

Add these commands after the existing state commands:

```rust
#[tauri::command]
async fn fetch_aihot_selected_items(since: String, take: u16) -> Result<String, String> {
    fetch_aihot_url(selected_items_url(&since, take)?).await
}

#[tauri::command]
async fn fetch_aihot_hot_topics() -> Result<String, String> {
    fetch_aihot_url(hot_topics_url()?).await
}
```

Register the commands in `invoke_handler`:

```rust
        .invoke_handler(tauri::generate_handler![
            get_data_file_path,
            load_app_state,
            save_app_state,
            fetch_aihot_selected_items,
            fetch_aihot_hot_topics
        ])
```

- [ ] **Step 5: Run Rust tests**

Run:

```bash
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml --lib
```

Expected: PASS for existing state persistence tests and the new AIHot helper tests.

- [ ] **Step 6: Commit**

```bash
git add apps/desktop/src-tauri/Cargo.toml apps/desktop/src-tauri/Cargo.lock apps/desktop/src-tauri/src/lib.rs
git commit -m "feat: add fixed aihot tauri commands"
```

## Task 3: 实现前端 AIHot 解码、日期和高亮逻辑

**Files:**
- Create: `apps/desktop/src/plugins/ai-news/aiHotClient.ts`
- Create: `apps/desktop/src/plugins/ai-news/aiHotClient.test.ts`

**Interfaces:**
- Consumes:
  - Tauri commands from Task 2 via `invoke<string>("fetch_aihot_selected_items", { since, take })`
  - Tauri commands from Task 2 via `invoke<string>("fetch_aihot_hot_topics")`
- Produces:
  - `type AiNewsItem`
  - `type AiHotTopic`
  - `type DailyNewsResult`
  - `type AiHotTransport`
  - `const tauriAiHotTransport`
  - `fetchDailyNews(options?: FetchDailyNewsOptions): Promise<DailyNewsResult>`
  - `fetchHotTopics(options?: FetchHotTopicsOptions): Promise<AiHotTopic[]>`

- [ ] **Step 1: Write failing client tests**

Create `apps/desktop/src/plugins/ai-news/aiHotClient.test.ts`:

```ts
import { describe, expect, it, vi } from "vitest";
import {
  fetchDailyNews,
  fetchHotTopics,
  getShanghaiDateKey,
  getTopScoredIds,
  tauriAiHotTransport,
  type AiHotTransport,
} from "./aiHotClient";
import { invoke } from "@tauri-apps/api/core";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

const invokeMock = vi.mocked(invoke);

function transport(payload: unknown): AiHotTransport {
  return {
    fetchSelectedItems: vi.fn(async () => payload),
    fetchHotTopics: vi.fn(async () => payload),
  };
}

describe("aiHotClient", () => {
  it("通过 Tauri 固定命令请求每日资讯和热点资讯", async () => {
    invokeMock.mockResolvedValueOnce(JSON.stringify({ items: [] }));
    invokeMock.mockResolvedValueOnce(JSON.stringify({ items: [] }));

    await tauriAiHotTransport.fetchSelectedItems({
      since: "2026-07-10T16:00:00.000Z",
      take: 100,
    });
    await tauriAiHotTransport.fetchHotTopics();

    expect(invokeMock).toHaveBeenNthCalledWith(1, "fetch_aihot_selected_items", {
      since: "2026-07-10T16:00:00.000Z",
      take: 100,
    });
    expect(invokeMock).toHaveBeenNthCalledWith(2, "fetch_aihot_hot_topics");
  });

  it("按北京时间计算今天、昨天和 since", async () => {
    const mockedTransport = transport({ items: [] });

    const result = await fetchDailyNews({
      now: new Date("2026-07-12T02:30:00.000Z"),
      transport: mockedTransport,
    });

    expect(mockedTransport.fetchSelectedItems).toHaveBeenCalledWith({
      since: "2026-07-10T16:00:00.000Z",
      take: 100,
    });
    expect(result.todayKey).toBe("2026-07-12");
    expect(result.yesterdayKey).toBe("2026-07-11");
  });

  it("解码每日资讯，跳过缺少必要字段的条目，并只保留今天和昨天", async () => {
    const result = await fetchDailyNews({
      now: new Date("2026-07-12T02:30:00.000Z"),
      transport: transport({
        items: [
          {
            id: "today-1",
            source: "量子位",
            title: "今日高分",
            summary: "今日摘要",
            permalink: "https://aihot.virxact.com/items/today-1",
            publishedAt: "2026-07-12T01:00:00.000Z",
            score: 99,
          },
          {
            id: "yesterday-1",
            source: "机器之心",
            title: "昨日资讯",
            summary: "昨日摘要",
            permalink: "https://aihot.virxact.com/items/yesterday-1",
            publishedAt: "2026-07-11T01:00:00.000Z",
            score: 88,
          },
          {
            id: "old-1",
            source: "旧来源",
            title: "旧资讯",
            summary: "旧摘要",
            permalink: "https://aihot.virxact.com/items/old-1",
            publishedAt: "2026-07-09T01:00:00.000Z",
            score: 77,
          },
          {
            id: "bad-1",
            source: "缺标题来源",
            summary: "缺标题",
            permalink: "https://aihot.virxact.com/items/bad-1",
            publishedAt: "2026-07-12T01:00:00.000Z",
            score: 66,
          },
        ],
      }),
    });

    expect(result.groups).toEqual([
      {
        label: "今天",
        dateKey: "2026-07-12",
        items: [
          expect.objectContaining({ id: "today-1", title: "今日高分", score: 99 }),
        ],
      },
      {
        label: "昨天",
        dateKey: "2026-07-11",
        items: [
          expect.objectContaining({ id: "yesterday-1", title: "昨日资讯", score: 88 }),
        ],
      },
    ]);
  });

  it("只返回 score 有限数字的 TOP2 id，并在并列时保持原顺序", () => {
    expect(
      getTopScoredIds([
        { id: "a", score: 20 },
        { id: "b", score: 30 },
        { id: "c", score: 30 },
        { id: "d", score: null },
      ]),
    ).toEqual(new Set(["b", "c"]));
  });

  it("缺少 items 数组时报错", async () => {
    await expect(fetchDailyNews({ transport: transport({ count: 0 }) })).rejects.toThrow(
      "AIHot 响应缺少 items 数组",
    );
  });

  it("解码热点资讯并保留 API 顺序", async () => {
    const topics = await fetchHotTopics({
      transport: transport({
        items: [
          {
            id: "hot-1",
            source: "AIHot",
            title: "热点一",
            summary: "热点摘要",
            permalink: "https://aihot.virxact.com/items/hot-1",
            publishedAt: "2026-07-12T01:00:00.000Z",
            sourceCount: 12,
          },
          {
            id: "hot-2",
            source: "AIHot",
            title: "热点二",
            permalink: "https://aihot.virxact.com/items/hot-2",
            sourceCount: 8,
          },
        ],
      }),
    });

    expect(topics).toEqual([
      expect.objectContaining({ id: "hot-1", title: "热点一", sourceCount: 12 }),
      expect.objectContaining({ id: "hot-2", title: "热点二", summary: null, publishedAt: null }),
    ]);
  });

  it("用 Asia/Shanghai 生成日期键，不跟随设备本地时区", () => {
    expect(getShanghaiDateKey(new Date("2026-07-11T16:30:00.000Z"))).toBe("2026-07-12");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run:

```bash
npm run test --workspace apps/desktop -- src/plugins/ai-news/aiHotClient.test.ts
```

Expected: FAIL because `apps/desktop/src/plugins/ai-news/aiHotClient.ts` does not exist.

- [ ] **Step 3: Write minimal implementation**

Create `apps/desktop/src/plugins/ai-news/aiHotClient.ts` with these exported interfaces and functions:

```ts
import { invoke } from "@tauri-apps/api/core";

const SHANGHAI_TIME_ZONE = "Asia/Shanghai";
const DAILY_TAKE = 100;
const DAY_MS = 24 * 60 * 60 * 1000;

export type AiNewsItem = {
  id: string;
  source: string;
  title: string;
  summary: string;
  permalink: string;
  publishedAt: string;
  score: number | null;
};

export type AiHotTopic = {
  id: string;
  source: string;
  title: string;
  summary: string | null;
  permalink: string;
  publishedAt: string | null;
  sourceCount: number;
};

export type DailyNewsGroup = {
  label: "今天" | "昨天";
  dateKey: string;
  items: AiNewsItem[];
};

export type DailyNewsResult = {
  todayKey: string;
  yesterdayKey: string;
  groups: DailyNewsGroup[];
  topScoredIds: Set<string>;
};

export type AiHotTransport = {
  fetchSelectedItems(input: { since: string; take: number }): Promise<unknown>;
  fetchHotTopics(): Promise<unknown>;
};

export const tauriAiHotTransport: AiHotTransport = {
  async fetchSelectedItems(input) {
    const raw = await invoke<string>("fetch_aihot_selected_items", input);
    return JSON.parse(raw) as unknown;
  },
  async fetchHotTopics() {
    const raw = await invoke<string>("fetch_aihot_hot_topics");
    return JSON.parse(raw) as unknown;
  },
};

export type FetchDailyNewsOptions = {
  now?: Date;
  transport?: AiHotTransport;
};

export type FetchHotTopicsOptions = {
  transport?: AiHotTransport;
};

const shanghaiFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: SHANGHAI_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function getShanghaiDateKey(date: Date): string {
  const parts = shanghaiFormatter.formatToParts(date);
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;

  if (!year || !month || !day) {
    throw new Error("无法生成北京时间日期键");
  }

  return `${year}-${month}-${day}`;
}

function shanghaiDateKeyToUtcMs(dateKey: string): number {
  const [year, month, day] = dateKey.split("-").map(Number);
  return Date.UTC(year, month - 1, day) - 8 * 60 * 60 * 1000;
}

function getDailyWindow(now: Date) {
  const todayKey = getShanghaiDateKey(now);
  const todayStartUtcMs = shanghaiDateKeyToUtcMs(todayKey);
  const yesterdayStartUtcMs = todayStartUtcMs - DAY_MS;
  const yesterdayKey = getShanghaiDateKey(new Date(yesterdayStartUtcMs + 12 * 60 * 60 * 1000));

  return {
    todayKey,
    yesterdayKey,
    since: new Date(yesterdayStartUtcMs).toISOString(),
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function readString(record: Record<string, unknown>, key: string): string | null {
  const value = record[key];
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

function readOptionalString(record: Record<string, unknown>, key: string): string | null {
  const value = record[key];
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

function readFiniteNumber(record: Record<string, unknown>, key: string): number | null {
  const value = record[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function readItems(payload: unknown): unknown[] {
  const items = asRecord(payload).items;
  if (!Array.isArray(items)) {
    throw new Error("AIHot 响应缺少 items 数组");
  }
  return items;
}

function decodeNewsItems(payload: unknown): AiNewsItem[] {
  return readItems(payload).flatMap((entry) => {
    const record = asRecord(entry);
    const title = readString(record, "title");
    const source = readString(record, "source");
    const permalink = readString(record, "permalink");
    const publishedAt = readString(record, "publishedAt");

    if (!title || !source || !permalink || !publishedAt) {
      return [];
    }

    return [{
      id: readString(record, "id") ?? permalink,
      source,
      title,
      summary: readOptionalString(record, "summary") ?? "",
      permalink,
      publishedAt,
      score: readFiniteNumber(record, "score"),
    }];
  });
}

function decodeHotTopics(payload: unknown): AiHotTopic[] {
  return readItems(payload).flatMap((entry) => {
    const record = asRecord(entry);
    const title = readString(record, "title");
    const source = readString(record, "source");
    const permalink = readString(record, "permalink");

    if (!title || !source || !permalink) {
      return [];
    }

    return [{
      id: readString(record, "id") ?? permalink,
      source,
      title,
      summary: readOptionalString(record, "summary"),
      permalink,
      publishedAt: readOptionalString(record, "publishedAt"),
      sourceCount: readFiniteNumber(record, "sourceCount") ?? 0,
    }];
  });
}

export function getTopScoredIds(items: Array<Pick<AiNewsItem, "id" | "score">>): Set<string> {
  return new Set(
    items
      .map((item, index) => ({ ...item, index }))
      .filter((item) => item.score !== null && Number.isFinite(item.score))
      .sort((left, right) => {
        const scoreDelta = (right.score ?? 0) - (left.score ?? 0);
        return scoreDelta === 0 ? left.index - right.index : scoreDelta;
      })
      .slice(0, 2)
      .map((item) => item.id),
  );
}

export async function fetchDailyNews(options: FetchDailyNewsOptions = {}): Promise<DailyNewsResult> {
  const transport = options.transport ?? tauriAiHotTransport;
  const { todayKey, yesterdayKey, since } = getDailyWindow(options.now ?? new Date());
  const payload = await transport.fetchSelectedItems({ since, take: DAILY_TAKE });
  const items = decodeNewsItems(payload);
  const todayItems = items
    .filter((item) => getShanghaiDateKey(new Date(item.publishedAt)) === todayKey)
    .sort((left, right) => new Date(right.publishedAt).getTime() - new Date(left.publishedAt).getTime());
  const yesterdayItems = items
    .filter((item) => getShanghaiDateKey(new Date(item.publishedAt)) === yesterdayKey)
    .sort((left, right) => new Date(right.publishedAt).getTime() - new Date(left.publishedAt).getTime());
  const orderedItems = [...todayItems, ...yesterdayItems];

  return {
    todayKey,
    yesterdayKey,
    groups: [
      { label: "今天", dateKey: todayKey, items: todayItems },
      { label: "昨天", dateKey: yesterdayKey, items: yesterdayItems },
    ],
    topScoredIds: getTopScoredIds(orderedItems),
  };
}

export async function fetchHotTopics(options: FetchHotTopicsOptions = {}): Promise<AiHotTopic[]> {
  const transport = options.transport ?? tauriAiHotTransport;
  return decodeHotTopics(await transport.fetchHotTopics());
}
```

- [ ] **Step 4: Run client tests**

Run:

```bash
npm run test --workspace apps/desktop -- src/plugins/ai-news/aiHotClient.test.ts
```

Expected: PASS for `aiHotClient.test.ts`.

- [ ] **Step 5: Commit**

```bash
git add apps/desktop/src/plugins/ai-news/aiHotClient.ts apps/desktop/src/plugins/ai-news/aiHotClient.test.ts
git commit -m "feat: add aihot client decoder"
```

## Task 4: 实现 AI资讯 React 插件

**Files:**
- Create: `apps/desktop/src/plugins/ai-news/AiNewsPlugin.tsx`
- Create: `apps/desktop/src/plugins/ai-news/AiNewsPlugin.test.tsx`

**Interfaces:**
- Consumes from Task 3:
  - `fetchDailyNews({ now, transport })`
  - `fetchHotTopics({ transport })`
  - `type AiHotTransport`
  - `type DailyNewsResult`
  - `type AiHotTopic`
- Produces:
  - `AiNewsPlugin(props?: { transport?: AiHotTransport; now?: () => Date; refreshIntervalMs?: number })`
  - The optional props are test seams only; production uses defaults.

- [ ] **Step 1: Write failing component tests**

Create `apps/desktop/src/plugins/ai-news/AiNewsPlugin.test.tsx`:

```tsx
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AiNewsPlugin } from "./AiNewsPlugin";
import type { AiHotTransport } from "./aiHotClient";

function dailyPayload(scoreA = 90, scoreB = 80) {
  return {
    items: [
      {
        id: "today-a",
        source: "量子位",
        title: "今日高分",
        summary: "今日摘要",
        permalink: "https://aihot.virxact.com/items/today-a",
        publishedAt: "2026-07-12T01:00:00.000Z",
        score: scoreA,
      },
      {
        id: "yesterday-b",
        source: "机器之心",
        title: "昨日第二",
        summary: "昨日摘要",
        permalink: "https://aihot.virxact.com/items/yesterday-b",
        publishedAt: "2026-07-11T01:00:00.000Z",
        score: scoreB,
      },
      {
        id: "today-c",
        source: "少数派",
        title: "今日第三",
        summary: "第三摘要",
        permalink: "https://aihot.virxact.com/items/today-c",
        publishedAt: "2026-07-12T00:30:00.000Z",
        score: 10,
      },
    ],
  };
}

function hotPayload(count = 12) {
  return {
    items: Array.from({ length: count }, (_, index) => ({
      id: `hot-${index + 1}`,
      source: "AIHot",
      title: `热点 ${index + 1}`,
      summary: `热点摘要 ${index + 1}`,
      permalink: `https://aihot.virxact.com/items/hot-${index + 1}`,
      publishedAt: "2026-07-12T01:00:00.000Z",
      sourceCount: count - index,
    })),
  };
}

function transport(): AiHotTransport {
  return {
    fetchSelectedItems: vi.fn(async () => dailyPayload()),
    fetchHotTopics: vi.fn(async () => hotPayload()),
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("AiNewsPlugin", () => {
  it("首次挂载立即刷新每日资讯和热点资讯，并加粗每日 score TOP2 标题", async () => {
    const mockedTransport = transport();

    render(
      <AiNewsPlugin
        now={() => new Date("2026-07-12T02:30:00.000Z")}
        transport={mockedTransport}
      />,
    );

    expect(screen.getByText("正在加载 AI资讯...")).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: "今日高分" })).toBeInTheDocument();
    expect(mockedTransport.fetchSelectedItems).toHaveBeenCalledTimes(1);
    expect(mockedTransport.fetchHotTopics).toHaveBeenCalledTimes(1);
    expect(screen.getByText("今日高分").closest("strong")).not.toBeNull();
    expect(screen.getByText("昨日第二").closest("strong")).not.toBeNull();
    expect(screen.getByText("今日第三").closest("strong")).toBeNull();
  });

  it("每 5 分钟自动刷新每日资讯和热点资讯", async () => {
    vi.useFakeTimers();
    const mockedTransport = transport();

    render(
      <AiNewsPlugin
        now={() => new Date("2026-07-12T02:30:00.000Z")}
        refreshIntervalMs={300_000}
        transport={mockedTransport}
      />,
    );

    await waitFor(() => expect(mockedTransport.fetchSelectedItems).toHaveBeenCalledTimes(1));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(300_000);
    });

    expect(mockedTransport.fetchSelectedItems).toHaveBeenCalledTimes(2);
    expect(mockedTransport.fetchHotTopics).toHaveBeenCalledTimes(2);
  });

  it("手动刷新只刷新当前 Tab", async () => {
    const mockedTransport = transport();

    render(
      <AiNewsPlugin
        now={() => new Date("2026-07-12T02:30:00.000Z")}
        transport={mockedTransport}
      />,
    );

    await screen.findByRole("link", { name: "今日高分" });
    await userEvent.click(screen.getByRole("button", { name: "热点资讯" }));
    await userEvent.click(screen.getByRole("button", { name: "刷新AI资讯" }));

    expect(mockedTransport.fetchSelectedItems).toHaveBeenCalledTimes(1);
    expect(mockedTransport.fetchHotTopics).toHaveBeenCalledTimes(2);
  });

  it("有缓存时刷新失败保留上次结果", async () => {
    const mockedTransport: AiHotTransport = {
      fetchSelectedItems: vi
        .fn()
        .mockResolvedValueOnce(dailyPayload())
        .mockRejectedValueOnce(new Error("network down")),
      fetchHotTopics: vi.fn(async () => hotPayload()),
    };

    render(
      <AiNewsPlugin
        now={() => new Date("2026-07-12T02:30:00.000Z")}
        transport={mockedTransport}
      />,
    );

    await screen.findByRole("link", { name: "今日高分" });
    await userEvent.click(screen.getByRole("button", { name: "刷新AI资讯" }));

    expect(await screen.findByText("刷新失败，已保留上次结果")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "今日高分" })).toBeInTheDocument();
  });

  it("热点资讯超过 10 条时支持上一页和下一页", async () => {
    const mockedTransport = transport();

    render(
      <AiNewsPlugin
        now={() => new Date("2026-07-12T02:30:00.000Z")}
        transport={mockedTransport}
      />,
    );

    await screen.findByRole("link", { name: "今日高分" });
    await userEvent.click(screen.getByRole("button", { name: "热点资讯" }));

    expect(screen.getByRole("link", { name: "热点 1" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "热点 11" })).not.toBeInTheDocument();

    const pagination = screen.getByRole("navigation", { name: "热点资讯分页" });
    await userEvent.click(within(pagination).getByRole("button", { name: "下一页" }));

    expect(screen.getByRole("link", { name: "热点 11" })).toBeInTheDocument();
    expect(within(pagination).getByRole("button", { name: "下一页" })).toBeDisabled();
    expect(within(pagination).getByRole("button", { name: "上一页" })).toBeEnabled();
  });

  it("无缓存失败时显示加载失败", async () => {
    const mockedTransport: AiHotTransport = {
      fetchSelectedItems: vi.fn(async () => {
        throw new Error("HTTP 500");
      }),
      fetchHotTopics: vi.fn(async () => hotPayload()),
    };

    render(
      <AiNewsPlugin
        now={() => new Date("2026-07-12T02:30:00.000Z")}
        transport={mockedTransport}
      />,
    );

    expect(await screen.findByText("AI资讯加载失败")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run:

```bash
npm run test --workspace apps/desktop -- src/plugins/ai-news/AiNewsPlugin.test.tsx
```

Expected: FAIL because `AiNewsPlugin.tsx` does not exist.

- [ ] **Step 3: Implement the plugin component**

Create `apps/desktop/src/plugins/ai-news/AiNewsPlugin.tsx` with this structure:

```tsx
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  fetchDailyNews,
  fetchHotTopics,
  getShanghaiDateKey,
  tauriAiHotTransport,
  type AiHotTopic,
  type AiHotTransport,
  type DailyNewsResult,
} from "./aiHotClient";

const DEFAULT_REFRESH_INTERVAL_MS = 300_000;
const HOT_PAGE_SIZE = 10;

type RemoteState<T> =
  | { status: "idle"; data: null; error: null; refreshing: false }
  | { status: "loading"; data: null; error: null; refreshing: false }
  | { status: "ready"; data: T; error: null; refreshing: boolean }
  | { status: "stale"; data: T; error: string; refreshing: false }
  | { status: "error"; data: null; error: string; refreshing: false };

type ActiveTab = "daily" | "hot";

type AiNewsPluginProps = {
  now?: () => Date;
  refreshIntervalMs?: number;
  transport?: AiHotTransport;
};

const initialState = { status: "idle", data: null, error: null, refreshing: false } as const;

function toLoadingState<T>(state: RemoteState<T>): RemoteState<T> {
  if (state.data) {
    return { ...state, status: "ready", refreshing: true };
  }
  return { status: "loading", data: null, error: null, refreshing: false };
}

function toErrorState<T>(state: RemoteState<T>, error: unknown): RemoteState<T> {
  const message = error instanceof Error ? error.message : "未知错误";
  if (state.data) {
    return { status: "stale", data: state.data, error: message, refreshing: false };
  }
  return { status: "error", data: null, error: message, refreshing: false };
}

function formatShanghaiTime(value: string | null): string {
  if (!value) {
    return "";
  }

  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function StateText<T>({ state }: { state: RemoteState<T> }) {
  if (state.status === "loading" || state.status === "idle") {
    return <p className="ai-news__state">正在加载 AI资讯...</p>;
  }
  if (state.status === "error") {
    return <p className="ai-news__state ai-news__state--error">AI资讯加载失败</p>;
  }
  if (state.status === "stale") {
    return <p className="ai-news__state ai-news__state--error">刷新失败，已保留上次结果</p>;
  }
  return null;
}
```

Then implement `AiNewsPlugin` with these lifecycle rules:

```tsx
export function AiNewsPlugin({
  now = () => new Date(),
  refreshIntervalMs = DEFAULT_REFRESH_INTERVAL_MS,
  transport = tauriAiHotTransport,
}: AiNewsPluginProps) {
  const [activeTab, setActiveTab] = useState<ActiveTab>("daily");
  const [dailyState, setDailyState] = useState<RemoteState<DailyNewsResult>>(initialState);
  const [hotState, setHotState] = useState<RemoteState<AiHotTopic[]>>(initialState);
  const [hotPage, setHotPage] = useState(1);
  const mountedRef = useRef(false);
  const dailyRequestRef = useRef(0);
  const hotRequestRef = useRef(0);

  const loadDaily = useCallback(async () => {
    const requestId = dailyRequestRef.current + 1;
    dailyRequestRef.current = requestId;
    setDailyState((current) => toLoadingState(current));
    try {
      const result = await fetchDailyNews({ now: now(), transport });
      if (mountedRef.current && requestId === dailyRequestRef.current) {
        setDailyState({ status: "ready", data: result, error: null, refreshing: false });
      }
    } catch (error) {
      if (mountedRef.current && requestId === dailyRequestRef.current) {
        setDailyState((current) => toErrorState(current, error));
      }
    }
  }, [now, transport]);

  const loadHot = useCallback(async () => {
    const requestId = hotRequestRef.current + 1;
    hotRequestRef.current = requestId;
    setHotState((current) => toLoadingState(current));
    try {
      const result = await fetchHotTopics({ transport });
      if (mountedRef.current && requestId === hotRequestRef.current) {
        setHotPage(1);
        setHotState({ status: "ready", data: result, error: null, refreshing: false });
      }
    } catch (error) {
      if (mountedRef.current && requestId === hotRequestRef.current) {
        setHotState((current) => toErrorState(current, error));
      }
    }
  }, [transport]);

  const refreshAll = useCallback(() => {
    void loadDaily();
    void loadHot();
  }, [loadDaily, loadHot]);

  useEffect(() => {
    mountedRef.current = true;
    refreshAll();
    const timer = window.setInterval(refreshAll, refreshIntervalMs);

    return () => {
      mountedRef.current = false;
      window.clearInterval(timer);
    };
  }, [refreshAll, refreshIntervalMs]);

  const handleManualRefresh = () => {
    if (activeTab === "daily") {
      void loadDaily();
      return;
    }
    void loadHot();
  };

  const hotItems = hotState.data ?? [];
  const totalHotPages = Math.max(1, Math.ceil(hotItems.length / HOT_PAGE_SIZE));
  const visibleHotItems = hotItems.slice((hotPage - 1) * HOT_PAGE_SIZE, hotPage * HOT_PAGE_SIZE);

  return (
    <section className="ai-news" aria-label="AI资讯">
      <div className="ai-news__toolbar">
        <div className="ai-news__tabs" role="group" aria-label="AI资讯分类">
          <button aria-pressed={activeTab === "daily"} onClick={() => setActiveTab("daily")} type="button">
            每日资讯
          </button>
          <button aria-pressed={activeTab === "hot"} onClick={() => setActiveTab("hot")} type="button">
            热点资讯
          </button>
        </div>
        <button className="ai-news__refresh" onClick={handleManualRefresh} type="button">
          刷新AI资讯
        </button>
      </div>

      {activeTab === "daily" ? (
        <DailyNewsView state={dailyState} />
      ) : (
        <HotNewsView
          currentPage={hotPage}
          items={visibleHotItems}
          onNext={() => setHotPage((page) => Math.min(totalHotPages, page + 1))}
          onPrevious={() => setHotPage((page) => Math.max(1, page - 1))}
          state={hotState}
          totalPages={totalHotPages}
        />
      )}
    </section>
  );
}
```

Add `DailyNewsView` and `HotNewsView` below the component. Keep them in the same file because they are only used by `AiNewsPlugin`:

```tsx
function DailyNewsView({ state }: { state: RemoteState<DailyNewsResult> }) {
  return (
    <div className="ai-news__content">
      <StateText state={state} />
      {state.data?.groups.map((group) => (
        <section className="ai-news__group" key={group.dateKey}>
          <h4>{group.label}</h4>
          {group.items.length === 0 ? (
            <p className="ai-news__empty">暂无资讯</p>
          ) : (
            <ul className="ai-news__list">
              {group.items.map((item) => (
                <li className="ai-news__item" key={item.id}>
                  <p className="ai-news__meta">{item.source} · {formatShanghaiTime(item.publishedAt)}</p>
                  <a href={item.permalink} rel="noreferrer" target="_blank">
                    {state.data.topScoredIds.has(item.id) ? <strong>{item.title}</strong> : item.title}
                  </a>
                  {item.summary ? <p className="ai-news__summary">{item.summary}</p> : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}

function HotNewsView({
  currentPage,
  items,
  onNext,
  onPrevious,
  state,
  totalPages,
}: {
  currentPage: number;
  items: AiHotTopic[];
  onNext: () => void;
  onPrevious: () => void;
  state: RemoteState<AiHotTopic[]>;
  totalPages: number;
}) {
  return (
    <div className="ai-news__content">
      <StateText state={state} />
      {state.data && items.length === 0 ? <p className="ai-news__empty">暂无资讯</p> : null}
      {items.length > 0 ? (
        <ul className="ai-news__list">
          {items.map((item) => (
            <li className="ai-news__item" key={item.id}>
              <p className="ai-news__meta">
                {item.source}
                {item.publishedAt ? ` · ${formatShanghaiTime(item.publishedAt)}` : ""}
                {` · ${item.sourceCount} 个来源`}
              </p>
              <a href={item.permalink} rel="noreferrer" target="_blank">{item.title}</a>
              {item.summary ? <p className="ai-news__summary">{item.summary}</p> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {state.data && state.data.length > HOT_PAGE_SIZE ? (
        <nav aria-label="热点资讯分页" className="ai-news__pagination">
          <button disabled={currentPage === 1} onClick={onPrevious} type="button">上一页</button>
          <span>第 {currentPage} / {totalPages} 页</span>
          <button disabled={currentPage === totalPages} onClick={onNext} type="button">下一页</button>
        </nav>
      ) : null}
    </div>
  );
}
```

- [ ] **Step 4: Run component tests**

Run:

```bash
npm run test --workspace apps/desktop -- src/plugins/ai-news/AiNewsPlugin.test.tsx
```

Expected: PASS for `AiNewsPlugin.test.tsx`.

- [ ] **Step 5: Commit**

```bash
git add apps/desktop/src/plugins/ai-news/AiNewsPlugin.tsx apps/desktop/src/plugins/ai-news/AiNewsPlugin.test.tsx
git commit -m "feat: add ai news plugin ui"
```

## Task 5: 接入工作台、追加样式并重写 README

**Files:**
- Modify: `apps/desktop/src/workbench/WorkbenchPage.tsx`
- Modify: `apps/desktop/src/workbench/WorkbenchPage.test.tsx`
- Modify: `apps/desktop/src/app/app.css`
- Modify: `README.md`

**Interfaces:**
- Consumes:
  - `PluginId` `"ai-news"` from Task 1
  - `AiNewsPlugin` from Task 4
- Produces:
  - 工作台可以从插件库添加并渲染 `AI资讯`
  - `AI资讯` 卡片样式
  - 根 README 的当前启动与插件说明

- [ ] **Step 1: Write failing workbench tests**

At the top of `apps/desktop/src/workbench/WorkbenchPage.test.tsx`, add a mock for the new plugin:

```tsx
const aiNewsRenderMock = vi.hoisted(() => vi.fn());

vi.mock("../plugins/ai-news/AiNewsPlugin", () => ({
  AiNewsPlugin: () => {
    aiNewsRenderMock();
    return <div>AI资讯测试组件</div>;
  },
}));
```

Add these tests near the existing plugin drawer tests:

```tsx
  it("插件库展示 AI资讯，未添加前不会挂载 AI资讯组件", async () => {
    aiNewsRenderMock.mockClear();

    render(<WorkbenchPage platform={bridge()} />);

    await userEvent.click(await screen.findByRole("button", { name: "打开插件库" }));

    expect(screen.getByRole("button", { name: "添加 AI资讯" })).toBeInTheDocument();
    expect(aiNewsRenderMock).not.toHaveBeenCalled();
  });

  it("添加 AI资讯 后工作台渲染插件组件", async () => {
    aiNewsRenderMock.mockClear();

    render(<WorkbenchPage platform={bridge()} />);

    await userEvent.click(await screen.findByRole("button", { name: "打开插件库" }));
    await userEvent.click(screen.getByRole("button", { name: "添加 AI资讯" }));
    await userEvent.click(screen.getByRole("button", { name: "关闭插件库" }));

    expect(screen.getByLabelText("工作台")).toHaveTextContent("AI资讯");
    expect(screen.getByText("AI资讯测试组件")).toBeInTheDocument();
    expect(aiNewsRenderMock).toHaveBeenCalled();
  });
```

- [ ] **Step 2: Run workbench test to verify it fails**

Run:

```bash
npm run test --workspace apps/desktop -- src/workbench/WorkbenchPage.test.tsx
```

Expected: FAIL because `WorkbenchPage` does not include `ai-news` in statuses or render branches.

- [ ] **Step 3: Wire AI资讯 into WorkbenchPage**

In `apps/desktop/src/workbench/WorkbenchPage.tsx`, import the plugin:

```tsx
import { AiNewsPlugin } from "../plugins/ai-news/AiNewsPlugin";
```

Extend `createPluginSummary(pluginId: PluginId)`:

```tsx
  if (pluginId === "ai-news") {
    return {
      lines: ["每日精选与热点追踪", "AIHot 公开资讯"],
      accent: "ai-news",
      primary: "刷新",
      rows: ["每日资讯", "热点资讯"],
    };
  }
```

Extend both status objects:

```tsx
      "ai-news": "not-added",
```

and:

```tsx
      "ai-news": getPluginDrawerStatus(appState, "ai-news"),
```

Add the render branch next to the existing plugin branches:

```tsx
                    ) : instance.pluginId === "ai-news" ? (
                      <div className="plugin-card__body plugin-card__body--ai-news">
                        <AiNewsPlugin />
                      </div>
                    ) : (
```

Do not edit the `health-reminder`, `json-tools` or `qr-code-generator` branch bodies.

- [ ] **Step 4: Append AI资讯 styles**

Append only AI资讯-specific selectors to `apps/desktop/src/app/app.css`:

```css
.plugin-card--ai-news {
  border-color: rgba(20, 184, 166, 0.26);
}

.plugin-card__body--ai-news {
  overflow: hidden;
  padding: 0;
}

.ai-news {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 100%;
}

.ai-news__toolbar {
  align-items: center;
  border-bottom: 1px solid rgba(15, 23, 42, 0.08);
  display: flex;
  gap: 8px;
  justify-content: space-between;
  padding: 12px 12px 10px;
}

.ai-news__tabs {
  display: inline-flex;
  gap: 4px;
}

.ai-news__tabs button,
.ai-news__refresh,
.ai-news__pagination button {
  border: 1px solid rgba(15, 23, 42, 0.12);
  border-radius: 8px;
  background: #ffffff;
  color: #0f172a;
  font: inherit;
  min-height: 32px;
  padding: 0 10px;
}

.ai-news__tabs button[aria-pressed="true"] {
  background: #0f766e;
  border-color: #0f766e;
  color: #ffffff;
}

.ai-news__refresh {
  white-space: nowrap;
}

.ai-news__content {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 12px;
  overflow: auto;
  padding: 0 12px 12px;
}

.ai-news__group h4 {
  color: #334155;
  font-size: 0.78rem;
  margin: 0 0 8px;
}

.ai-news__list {
  display: grid;
  gap: 10px;
  list-style: none;
  margin: 0;
  padding: 0;
}

.ai-news__item {
  border: 1px solid rgba(15, 23, 42, 0.08);
  border-radius: 8px;
  padding: 10px;
}

.ai-news__item a {
  color: #0f172a;
  display: inline-block;
  font-size: 0.92rem;
  line-height: 1.35;
  text-decoration: none;
}

.ai-news__item a:hover {
  text-decoration: underline;
}

.ai-news__meta,
.ai-news__summary,
.ai-news__state,
.ai-news__empty {
  color: #64748b;
  font-size: 0.78rem;
  line-height: 1.45;
  margin: 0;
}

.ai-news__summary {
  margin-top: 6px;
}

.ai-news__state--error {
  color: #b42318;
}

.ai-news__pagination {
  align-items: center;
  display: flex;
  gap: 8px;
  justify-content: flex-end;
}

.ai-news__pagination span {
  color: #475569;
  font-size: 0.78rem;
}
```

- [ ] **Step 5: Rewrite README**

Replace `README.md` with this structure:

````md
# 花生桌面

花生桌面是一个本地优先的插件化个人工作台。仓库名沿用 Personal Work Console，但当前产品入口以桌面客户端为主。

## 本地启动

```bash
npm install
npm run dev
```

`npm run dev` 会启动 `apps/desktop` 的 Vite 开发服务。需要运行 Tauri 桌面壳时使用：

```bash
npm run tauri -- dev
```

## 常用命令

```bash
npm run test
npm run build
npm run tauri -- build
```

- `npm run test`：运行所有 workspace 测试。
- `npm run build`：构建桌面前端。
- `npm run tauri -- build`：构建 Tauri 桌面应用。

## 目录结构

- `apps/desktop`：Tauri 桌面客户端和 React 工作台。
- `packages`：插件协议、存储、工作台核心等共享包。
- `docs/changes`：按 Change ID 管理的 PRD、spec、plan 和 review。
- `prototypes`：历史原型，正式代码不得从这里导入。

## 支持的内置插件

| 插件 | 功能 |
| --- | --- |
| 健康提醒 | 配置间隔或固定时间提醒，并通过 macOS 桌面通知提示用户。 |
| JSON 工具 | 格式化、压缩 JSON，并把结果写入剪贴板。 |
| 二维码生成器 | 根据文本生成二维码，支持复制二维码内容和从本地图片解码。 |
| AI资讯 | 读取 AIHot 公开 API，展示每日资讯和热点资讯，支持手动刷新、打开时刷新和 5 分钟自动刷新。 |

## 数据与边界

- 工作台布局、插件添加状态和插件配置保存在本地。
- AI资讯只读取 AIHot 公开 API，不持久化资讯数据。
- 除 AI资讯读取公开资讯外，当前产品不引入账号、云同步、AI API Key 或大模型调用。
````

- [ ] **Step 6: Run focused tests**

Run:

```bash
npm run test --workspace apps/desktop -- src/workbench/WorkbenchPage.test.tsx
```

Expected: PASS for `WorkbenchPage.test.tsx`.

- [ ] **Step 7: Commit**

```bash
git add apps/desktop/src/workbench/WorkbenchPage.tsx apps/desktop/src/workbench/WorkbenchPage.test.tsx apps/desktop/src/app/app.css README.md
git commit -m "feat: wire ai news into workbench"
```

## Task 6: 全量验证与 AIHot 页面抽样核对

**Files:**
- No planned source changes.
- If verification exposes a bug, fix only the file that caused the failure and add or update the narrowest relevant test.

**Interfaces:**
- Consumes all previous tasks.
- Produces final evidence for Change 0005 implementation.

- [ ] **Step 1: Run all tests**

Run:

```bash
npm run test
```

Expected: PASS across all workspaces.

- [ ] **Step 2: Run desktop frontend build**

Run:

```bash
npm run build
```

Expected: PASS with `tsc && vite build`.

- [ ] **Step 3: Run Rust tests**

Run:

```bash
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml --lib
```

Expected: PASS for persistence helpers and AIHot request helpers.

- [ ] **Step 4: Verify AIHot API data**

Run:

```bash
curl -sS -A 'pwc-ai-news/0.1 (+https://aihot.virxact.com/)' 'https://aihot.virxact.com/api/public/items?mode=selected&since=2026-07-10T16%3A00%3A00.000Z&take=100' | python3 -c 'import json,sys; data=json.load(sys.stdin); print("\n".join("{} | {} | {} | {}".format(item.get("source",""), item.get("title",""), item.get("publishedAt",""), item.get("permalink","")) for item in data.get("items", [])[:2]))'
```

Expected: prints at least two API items with source, title, time and AIHot permalink.

Run:

```bash
curl -sS -A 'pwc-ai-news/0.1 (+https://aihot.virxact.com/)' 'https://aihot.virxact.com/api/public/hot-topics' | python3 -c 'import json,sys; data=json.load(sys.stdin); print("\n".join("{} | {} | {}".format(item.get("title",""), item.get("sourceCount",""), item.get("permalink","")) for item in data.get("items", [])[:1]))'
```

Expected: prints one hot topic with title, source count and AIHot permalink.

- [ ] **Step 5: Verify AIHot page sampling**

Open `https://aihot.virxact.com/` in a browser and compare:

```text
每日资讯样本 1：API source/title/publishedAt/permalink 与页面展示一致。
每日资讯样本 2：API source/title/publishedAt/permalink 与页面展示一致。
热点资讯样本 1：API title/sourceCount/permalink 与页面展示一致。
```

If the page layout does not expose one of these fields, record the missing field as page-verification limitation and keep API verification as the runtime source of truth.

- [ ] **Step 6: Inspect git diff for plugin isolation**

Run:

```bash
git diff --name-only HEAD~5..HEAD
```

Expected: output does not include:

```text
apps/desktop/src/plugins/health/
apps/desktop/src/plugins/json/
apps/desktop/src/plugins/qr/
```

- [ ] **Step 7: Final commit if verification fixes were needed**

If Step 1 to Step 6 required a bug fix, commit it:

```bash
git status --short
git add README.md packages/plugin-contract/src/index.ts packages/plugin-contract/src/index.test.ts apps/desktop/src-tauri/Cargo.toml apps/desktop/src-tauri/Cargo.lock apps/desktop/src-tauri/src/lib.rs apps/desktop/src/plugins/ai-news/aiHotClient.ts apps/desktop/src/plugins/ai-news/aiHotClient.test.ts apps/desktop/src/plugins/ai-news/AiNewsPlugin.tsx apps/desktop/src/plugins/ai-news/AiNewsPlugin.test.tsx apps/desktop/src/workbench/WorkbenchPage.tsx apps/desktop/src/workbench/WorkbenchPage.test.tsx apps/desktop/src/app/app.css
git commit -m "fix: complete ai news verification fixes"
```

If no bug fix was needed, do not create an empty commit.

## Self-Review

**Spec coverage:** Tasks cover README rewrite, plugin registration, Tauri `User-Agent` request channel, daily selected items API, hot topics API, Beijing date grouping, TOP2 score highlighting, memory-only runtime state, mount/timer refresh behavior, manual current-tab refresh, local hot pagination, plugin drawer integration, failure states, and page/API sampling verification.

**Placeholder scan:** This plan does not contain `TBD`, `TODO`, `implement later`, or open-ended validation instructions. Each task has exact files, code snippets, commands and expected results.

**Type consistency:** `PluginId` uses `"ai-news"` everywhere; the manifest name is `AI资讯`; Tauri commands are `fetch_aihot_selected_items` and `fetch_aihot_hot_topics`; frontend transport functions are `fetchSelectedItems` and `fetchHotTopics`; React component consumes the exported `AiHotTransport`, `DailyNewsResult` and `AiHotTopic` types from `aiHotClient.ts`.
