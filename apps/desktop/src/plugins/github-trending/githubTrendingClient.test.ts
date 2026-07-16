import { invoke } from "@tauri-apps/api/core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  decodeGithubTrendingConfig,
  fetchGithubTrendingRefresh,
  getShanghaiDateKey,
  parseGithubTrendingHtml,
  prepareReadmeSource,
  tauriGithubTrendingTransport,
  type GithubTrendingItem,
  type GithubTrendingTransport,
  type GithubSummaryInput,
} from "./githubTrendingClient";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

const invokeMock = vi.mocked(invoke);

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

const monthlyHtml = [
  "<main>",
  '<article class="Box-row">',
  '<h2><a href="/openai/codex">openai / codex</a></h2>',
  '<p class="col-9">A coding agent.</p>',
  "<span>33,860 stars this month</span>",
  "</article>",
  "</main>",
].join("");

function longDescriptionHtml(period: "weekly" | "monthly", description: string) {
  const suffix = period === "weekly" ? "week" : "month";
  return [
    '<article class="Box-row">',
    '<h2><a href="/owner/long-description">owner / long-description</a></h2>',
    `<p class="col-9">${description}</p>`,
    `<span>321 stars this ${suffix}</span>`,
    "</article>",
  ].join("");
}

function cachedItem(overrides: Partial<GithubTrendingItem> = {}): GithubTrendingItem {
  return {
    fullName: "openai/codex",
    owner: "openai",
    repository: "codex",
    url: "https://github.com/openai/codex",
    periodStars: 2009,
    summary: "面向开发者的编程代理。",
    ...overrides,
  };
}

function transportFixture(
  overrides: Partial<GithubTrendingTransport> = {},
): GithubTrendingTransport {
  return {
    fetchTrending: vi.fn(async (period) => period === "weekly" ? weeklyHtml : monthlyHtml),
    fetchReadme: vi.fn(async () => "# Project\nUseful README overview."),
    translateSummaries: vi.fn(async (_apiKey: string, items: GithubSummaryInput[]) => ({
      items: items.map((item) => ({ id: item.id, summary: "提供实用能力的开源项目。" })),
    })),
    openRepository: vi.fn(async () => undefined),
    ...overrides,
  };
}

beforeEach(() => {
  invokeMock.mockReset();
});

describe("githubTrendingClient", () => {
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

  it("只接受当前周期对应的新增 star 文案", () => {
    expect(parseGithubTrendingHtml(monthlyHtml, "monthly")[0].periodStars).toBe(33860);
    expect(() => parseGithubTrendingHtml(monthlyHtml, "weekly")).toThrow(
      "GitHub Trending 条目不完整",
    );
  });

  it("必要字段缺失时拒绝整个周期", () => {
    const html = '<article class="Box-row"><h2><a href="/openai/codex">codex</a></h2></article>';
    expect(() => parseGithubTrendingHtml(html, "weekly")).toThrow(
      "GitHub Trending 条目不完整",
    );
  });

  it("只有明确空状态才能返回空数组", () => {
    expect(parseGithubTrendingHtml('<div class="blankslate"></div>', "weekly")).toEqual([]);
    expect(() => parseGithubTrendingHtml("<main></main>", "weekly")).toThrow(
      "GitHub Trending 页面结构无效",
    );
  });

  it("移除 README 注释、代码块和图片行，并限制为 6000 字符", () => {
    const raw = [
      "<!-- hidden -->",
      "![badge](https://img.example/badge.svg)",
      "# Product",
      "Solves a useful problem.",
      "~~~bash",
      "npm install product",
      "~~~",
      "x".repeat(7000),
    ].join("\n");

    const result = prepareReadmeSource(raw);

    expect(result).toContain("Product");
    expect(result).toContain("Solves a useful problem.");
    expect(result).not.toContain("hidden");
    expect(result).not.toContain("badge.svg");
    expect(result).not.toContain("npm install");
    expect(Array.from(result).length).toBeLessThanOrEqual(6000);
  });

  it("空配置解码为默认值", () => {
    expect(decodeGithubTrendingConfig({})).toEqual({ apiKey: "", cache: null });
  });

  it("逐字段解码合法 cache", () => {
    const cache = {
      dateKey: "2026-07-15",
      weekly: [cachedItem()],
      monthly: [],
    };

    expect(decodeGithubTrendingConfig({ apiKey: "test-deepseek-key", cache })).toEqual({
      apiKey: "test-deepseek-key",
      cache,
    });
  });

  it("有 Key 时拒绝英文 cache，无 Key 时接受英文 cache", () => {
    const cache = {
      dateKey: "2026-07-15",
      weekly: [cachedItem({ summary: "A coding agent." })],
      monthly: [],
    };

    expect(decodeGithubTrendingConfig({ apiKey: "test-deepseek-key", cache }).cache)
      .toBeNull();
    expect(decodeGithubTrendingConfig({ apiKey: "", cache }).cache).toEqual(cache);
  });

  it("非法 cache 被整体忽略但保留 API Key", () => {
    const invalidItems = [
      cachedItem({ periodStars: -1 }),
      cachedItem({ periodStars: 1.5 }),
      cachedItem({ summary: "" }),
      cachedItem({ summary: "中".repeat(151) }),
      cachedItem({ fullName: "other/codex" }),
      cachedItem({ url: "https://example.com/openai/codex" }),
    ];

    for (const item of invalidItems) {
      expect(decodeGithubTrendingConfig({
        apiKey: "test-deepseek-key",
        cache: { dateKey: "2026-07-15", weekly: [item], monthly: [] },
      })).toEqual({ apiKey: "test-deepseek-key", cache: null });
    }

    expect(decodeGithubTrendingConfig({
      apiKey: "test-deepseek-key",
      cache: { dateKey: "2026-02-30", weekly: [], monthly: [] },
    })).toEqual({ apiKey: "test-deepseek-key", cache: null });
  });

  it("北京时间跨 UTC 日期边界", () => {
    expect(getShanghaiDateKey(new Date("2026-07-14T16:00:00.000Z"))).toBe("2026-07-15");
  });

  it("默认 transport 只调用固定 Tauri 命令", async () => {
    invokeMock
      .mockResolvedValueOnce(weeklyHtml)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce('{"items":[]}')
      .mockResolvedValueOnce(undefined);

    await tauriGithubTrendingTransport.fetchTrending("weekly");
    await tauriGithubTrendingTransport.fetchReadme("openai", "codex");
    await tauriGithubTrendingTransport.translateSummaries("test-key", [{
      id: "openai/codex",
      sourceKind: "trending-description",
      text: "A coding agent.",
    }]);
    await tauriGithubTrendingTransport.openRepository("https://github.com/openai/codex");

    expect(invokeMock.mock.calls).toEqual([
      ["fetch_github_trending", { period: "weekly" }],
      ["fetch_github_readme", { owner: "openai", repository: "codex" }],
      ["translate_github_summaries", {
        apiKey: "test-key",
        items: [{
          id: "openai/codex",
          sourceKind: "trending-description",
          text: "A coding agent.",
        }],
      }],
      ["open_github_repository_url", { url: "https://github.com/openai/codex" }],
    ]);
  });

  it("只为缺失简介的仓库读取一次 README，并只批量翻译一次", async () => {
    const fetchReadme = vi.fn(async () => "# Project\nUseful README overview.");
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

  it("无 Key 时只获取两榜，跳过 README 和 DeepSeek 并缓存 GitHub 原文", async () => {
    const fetchReadme = vi.fn(async () => "# Project\nREADME overview.");
    const translateSummaries = vi.fn();
    const result = await fetchGithubTrendingRefresh({
      apiKey: "",
      now: new Date("2026-07-15T01:00:00.000Z"),
      transport: transportFixture({ fetchReadme, translateSummaries }),
    });

    expect(fetchReadme).not.toHaveBeenCalled();
    expect(translateSummaries).not.toHaveBeenCalled();
    expect(result.weekly.items?.map((item) => item.summary)).toEqual([
      "A coding agent.",
      "暂无简介",
    ]);
    expect(result.cache?.dateKey).toBe("2026-07-15");
  });

  it("无 Key 时完整缓存超过 150 字的 GitHub 原文且解码不截断", async () => {
    const description = "A".repeat(151);
    const fetchReadme = vi.fn(async () => null);
    const translateSummaries = vi.fn();
    const result = await fetchGithubTrendingRefresh({
      apiKey: "",
      now: new Date("2026-07-15T01:00:00.000Z"),
      transport: transportFixture({
        fetchTrending: vi.fn(async (period) => longDescriptionHtml(period, description)),
        fetchReadme,
        translateSummaries,
      }),
    });

    expect(fetchReadme).not.toHaveBeenCalled();
    expect(translateSummaries).not.toHaveBeenCalled();
    expect(result.weekly.items?.[0].summary).toBe(description);
    expect(result.cache).not.toBeNull();
    expect(decodeGithubTrendingConfig({ apiKey: "", cache: result.cache }).cache)
      .toEqual(result.cache);
  });

  it("超过 150 字的 Trending 简介改用 README 让 DeepSeek 总结", async () => {
    const description = "A".repeat(151);
    const fetchReadme = vi.fn(async () => "# Long project\nA focused README overview.");
    const translateSummaries = vi.fn(async (_apiKey: string, items: GithubSummaryInput[]) => ({
      items: items.map((item) => ({ id: item.id, summary: "这是一个聚焦核心能力的开源项目。" })),
    }));

    const result = await fetchGithubTrendingRefresh({
      apiKey: "test-deepseek-key",
      now: new Date("2026-07-15T01:00:00.000Z"),
      transport: transportFixture({
        fetchTrending: vi.fn(async (period) => longDescriptionHtml(period, description)),
        fetchReadme,
        translateSummaries,
      }),
    });

    expect(fetchReadme).toHaveBeenCalledTimes(1);
    expect(fetchReadme).toHaveBeenCalledWith("owner", "long-description");
    expect(translateSummaries).toHaveBeenCalledWith("test-deepseek-key", [{
      id: "owner/long-description",
      sourceKind: "readme",
      text: "# Long project A focused README overview.",
    }]);
    expect(result.weekly.items?.[0].summary).toBe("这是一个聚焦核心能力的开源项目。");
    expect(result.cache).not.toBeNull();
  });

  it("长简介总结失败时回退完整原简介而不是截断", async () => {
    const description = "A".repeat(151);
    const result = await fetchGithubTrendingRefresh({
      apiKey: "test-deepseek-key",
      now: new Date("2026-07-15T01:00:00.000Z"),
      transport: transportFixture({
        fetchTrending: vi.fn(async (period) => longDescriptionHtml(period, description)),
        translateSummaries: vi.fn(async () => {
          throw new Error("DeepSeek 请求失败");
        }),
      }),
    });

    expect(result.weekly.items?.[0].summary).toBe(description);
    expect(Array.from(result.weekly.items?.[0].summary ?? "")).toHaveLength(151);
    expect(result.cache).toBeNull();
  });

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

    expect(missingResult.weekly.items?.[1].summary).toBe("暂无简介");
    expect(missingResult.cache).not.toBeNull();
    expect(limitedResult.weekly.items?.[1].summary).toBe("暂无简介");
    expect(limitedResult.cache).toBeNull();
  });

  it("DeepSeek 整体失败时保留榜单并禁止缓存", async () => {
    const result = await fetchGithubTrendingRefresh({
      apiKey: "test-deepseek-key",
      now: new Date("2026-07-15T01:00:00.000Z"),
      transport: transportFixture({
        translateSummaries: vi.fn(async () => {
          throw new Error("DeepSeek 请求失败");
        }),
      }),
    });

    expect(result.weekly.items?.map((item) => item.summary)).toEqual([
      "A coding agent.",
      "暂无简介",
    ]);
    expect(result.cache).toBeNull();
  });

  it.each([
    ["非法 object", { items: "invalid" }],
    ["重复 id", { items: [
      { id: "openai/codex", summary: "中文一" },
      { id: "openai/codex", summary: "中文二" },
      { id: "owner/no-description", summary: "中文三" },
    ] }],
    ["未知 id", { items: [
      { id: "openai/codex", summary: "中文一" },
      { id: "owner/no-description", summary: "中文二" },
      { id: "unknown/repository", summary: "中文三" },
    ] }],
    ["无中文 summary", { items: [
      { id: "openai/codex", summary: "English only" },
      { id: "owner/no-description", summary: "中文二" },
    ] }],
    ["中文占比过低", { items: [
      { id: "openai/codex", summary: `中${"a".repeat(149)}` },
      { id: "owner/no-description", summary: "中文二" },
    ] }],
  ])("翻译响应%s时不缓存", async (_label, payload) => {
    const result = await fetchGithubTrendingRefresh({
      apiKey: "test-deepseek-key",
      now: new Date("2026-07-15T01:00:00.000Z"),
      transport: transportFixture({ translateSummaries: vi.fn(async () => payload) }),
    });

    expect(result.cache).toBeNull();
  });

  it("weekly 失败时仍展示 monthly，但不缓存", async () => {
    const result = await fetchGithubTrendingRefresh({
      apiKey: "test-deepseek-key",
      now: new Date("2026-07-15T01:00:00.000Z"),
      transport: transportFixture({
        fetchTrending: vi.fn(async (period) => {
          if (period === "weekly") {
            throw new Error("GitHub Trending 请求失败：HTTP 500");
          }
          return monthlyHtml;
        }),
      }),
    });

    expect(result.weekly).toEqual({ items: null, error: "周榜加载失败" });
    expect(result.monthly.items?.[0].fullName).toBe("openai/codex");
    expect(result.cache).toBeNull();
  });

  it("DeepSeek 返回超过 150 字时视为不完整结果，不直接截断也不缓存", async () => {
    const result = await fetchGithubTrendingRefresh({
      apiKey: "test-deepseek-key",
      now: new Date("2026-07-15T01:00:00.000Z"),
      transport: transportFixture({
        translateSummaries: vi.fn(async (_apiKey, items: GithubSummaryInput[]) => ({
          items: items.map((item) => ({ id: item.id, summary: `中${"😀".repeat(200)}` })),
        })),
      }),
    });

    expect(result.weekly.items?.[0].summary).toBe("A coding agent.");
    expect(result.weekly.items?.[1].summary).toBe("暂无简介");
    expect(result.cache).toBeNull();
  });

  it("两榜都没有待处理源文案时不调用 DeepSeek", async () => {
    const translateSummaries = vi.fn();
    const result = await fetchGithubTrendingRefresh({
      apiKey: "test-deepseek-key",
      now: new Date("2026-07-15T01:00:00.000Z"),
      transport: transportFixture({
        fetchTrending: vi.fn(async () => '<div class="blankslate"></div>'),
        translateSummaries,
      }),
    });

    expect(translateSummaries).not.toHaveBeenCalled();
    expect(result.cache).toEqual({ dateKey: "2026-07-15", weekly: [], monthly: [] });
  });
});
