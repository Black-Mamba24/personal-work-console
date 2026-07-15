import { invoke } from "@tauri-apps/api/core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  decodeGithubTrendingConfig,
  getShanghaiDateKey,
  parseGithubTrendingHtml,
  prepareReadmeSource,
  tauriGithubTrendingTransport,
  type GithubTrendingItem,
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
});
