import { describe, expect, it, vi } from "vitest";
import {
  fetchDailyNews,
  fetchHotNews,
  getShanghaiDateKey,
  getTopScoredIds,
  openAiHotUrl,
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
  };
}

describe("aiHotClient", () => {
  it("通过 Tauri 固定命令请求 selected items 并透传 cursor", async () => {
    invokeMock.mockResolvedValueOnce(JSON.stringify({ items: [] }));

    await tauriAiHotTransport.fetchSelectedItems({
      since: "2026-07-10T16:00:00.000Z",
      take: 100,
      cursor: "next-page",
    });

    expect(invokeMock).toHaveBeenCalledWith("fetch_aihot_selected_items", {
      since: "2026-07-10T16:00:00.000Z",
      take: 100,
      cursor: "next-page",
    });
  });

  it("通过 Tauri 固定命令打开 AIHot 链接", async () => {
    invokeMock.mockResolvedValueOnce(undefined);

    await openAiHotUrl("https://aihot.virxact.com/items/hot-1");

    expect(invokeMock).toHaveBeenCalledWith("open_aihot_url", {
      url: "https://aihot.virxact.com/items/hot-1",
    });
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

  it("跳过 publishedAt 无法解析的每日资讯，并保留合法记录", async () => {
    const result = await fetchDailyNews({
      now: new Date("2026-07-12T02:30:00.000Z"),
      transport: transport({
        items: [
          {
            id: "valid-1",
            source: "量子位",
            title: "合法资讯",
            summary: "合法摘要",
            permalink: "https://aihot.virxact.com/items/valid-1",
            publishedAt: "2026-07-12T01:00:00.000Z",
            score: 99,
          },
          {
            id: "malformed-1",
            source: "异常来源",
            title: "异常资讯",
            summary: "异常摘要",
            permalink: "https://aihot.virxact.com/items/malformed-1",
            publishedAt: "not-a-date",
            score: 88,
          },
        ],
      }),
    });

    expect(result.groups[0].items).toEqual([
      expect.objectContaining({ id: "valid-1", title: "合法资讯" }),
    ]);
  });

  it("跳过非 AIHot permalink 的每日资讯", async () => {
    const result = await fetchDailyNews({
      now: new Date("2026-07-12T02:30:00.000Z"),
      transport: transport({
        items: [
          {
            id: "valid-1",
            source: "量子位",
            title: "合法资讯",
            summary: "合法摘要",
            permalink: "https://aihot.virxact.com/items/valid-1",
            publishedAt: "2026-07-12T01:00:00.000Z",
            score: 99,
          },
          {
            id: "external-1",
            source: "外部来源",
            title: "外部链接",
            summary: "外部摘要",
            permalink: "https://example.com/items/external-1",
            publishedAt: "2026-07-12T01:00:00.000Z",
            score: 88,
          },
        ],
      }),
    });

    expect(result.groups[0].items).toEqual([
      expect.objectContaining({ id: "valid-1", title: "合法资讯" }),
    ]);
  });

  it("跳过日历日期无效的每日资讯", async () => {
    const result = await fetchDailyNews({
      now: new Date("2026-03-02T02:30:00.000Z"),
      transport: transport({
        items: [
          {
            id: "invalid-calendar-date",
            source: "异常来源",
            title: "不存在的日期",
            summary: "异常摘要",
            permalink: "https://aihot.virxact.com/items/invalid-calendar-date",
            publishedAt: "2026-02-30T01:00:00.000Z",
            score: 88,
          },
        ],
      }),
    });

    expect(result.groups).toEqual([
      { label: "今天", dateKey: "2026-03-02", items: [] },
      { label: "昨天", dateKey: "2026-03-01", items: [] },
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

  it("读取最近 7 个北京时间自然日全部分页并按 score 倒序取前 10 条", async () => {
    const firstPage = Array.from({ length: 10 }, (_, index) => ({
      id: `first-${index}`,
      source: "AIHot",
      title: `首屏 ${index}`,
      summary: "摘要",
      permalink: `https://aihot.virxact.com/items/first-${index}`,
      publishedAt: "2026-07-12T01:00:00.000Z",
      score: 70 - index,
    }));
    const fetchSelectedItems = vi.fn(async ({ cursor }: { cursor?: string }) =>
      cursor
        ? {
            items: [
              {
                id: "second-high",
                source: "AIHot",
                title: "第二页最高分",
                summary: "摘要",
                permalink: "https://aihot.virxact.com/items/second-high",
                publishedAt: "2026-07-07T01:00:00.000Z",
                score: 99,
              },
              {
                id: "second-null",
                source: "AIHot",
                title: "无分数",
                summary: "摘要",
                permalink: "https://aihot.virxact.com/items/second-null",
                publishedAt: "2026-07-07T00:00:00.000Z",
                score: null,
              },
            ],
            hasNext: false,
            nextCursor: null,
          }
        : { items: firstPage, hasNext: true, nextCursor: "next-page" },
    );

    const result = await fetchHotNews({
      now: new Date("2026-07-12T02:30:00.000Z"),
      transport: { fetchSelectedItems },
    });

    expect(fetchSelectedItems).toHaveBeenNthCalledWith(1, {
      since: "2026-07-05T16:00:00.000Z",
      take: 100,
    });
    expect(fetchSelectedItems).toHaveBeenNthCalledWith(2, {
      since: "2026-07-05T16:00:00.000Z",
      take: 100,
      cursor: "next-page",
    });
    expect(result).toHaveLength(10);
    expect(result[0]).toMatchObject({ id: "second-high", score: 99 });
    expect(result.map((item) => item.score)).toEqual([99, 70, 69, 68, 67, 66, 65, 64, 63, 62]);
  });

  it("score 并列时保持 API 原有相对顺序", async () => {
    const result = await fetchHotNews({
      now: new Date("2026-07-12T02:30:00.000Z"),
      transport: transport({
        items: [
          {
            id: "first",
            source: "AIHot",
            title: "先返回",
            summary: "摘要",
            permalink: "https://aihot.virxact.com/items/first",
            publishedAt: "2026-07-12T01:00:00.000Z",
            score: 88,
          },
          {
            id: "second",
            source: "AIHot",
            title: "后返回",
            summary: "摘要",
            permalink: "https://aihot.virxact.com/items/second",
            publishedAt: "2026-07-11T01:00:00.000Z",
            score: 88,
          },
        ],
        hasNext: false,
      }),
    });

    expect(result.map((item) => item.id)).toEqual(["first", "second"]);
  });

  it("hasNext 为 true 但缺少 nextCursor 时拒绝不完整热点排名", async () => {
    await expect(
      fetchHotNews({
        now: new Date("2026-07-12T02:30:00.000Z"),
        transport: transport({ items: [], hasNext: true }),
      }),
    ).rejects.toThrow("AIHot 响应缺少 nextCursor");
  });

  it.each([
    ["缺失", { items: [] }],
    ["字符串", { items: [], hasNext: "false" }],
  ])("hasNext %s时拒绝不完整热点排名", async (_label, payload) => {
    await expect(fetchHotNews({
      now: new Date("2026-07-12T02:30:00.000Z"),
      transport: transport(payload),
    })).rejects.toThrow("AIHot 响应 hasNext 必须是布尔值");
  });

  it("重复 nextCursor 时停止翻页", async () => {
    const fetchSelectedItems = vi
      .fn()
      .mockResolvedValueOnce({ items: [], hasNext: true, nextCursor: "same" })
      .mockResolvedValueOnce({ items: [], hasNext: true, nextCursor: "same" })
      .mockResolvedValueOnce({ items: [], hasNext: false });

    await expect(
      fetchHotNews({
        now: new Date("2026-07-12T02:30:00.000Z"),
        transport: { fetchSelectedItems },
      }),
    ).rejects.toThrow("AIHot 响应包含重复 nextCursor");
    expect(fetchSelectedItems).toHaveBeenCalledTimes(2);
  });

  it("用 Asia/Shanghai 生成日期键，不跟随设备本地时区", () => {
    expect(getShanghaiDateKey(new Date("2026-07-11T16:30:00.000Z"))).toBe("2026-07-12");
  });
});
