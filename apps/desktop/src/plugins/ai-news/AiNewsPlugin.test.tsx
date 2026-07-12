import { StrictMode } from "react";
import { act, render, screen, within } from "@testing-library/react";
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

function hotPayloadWithInvalidTimestamp() {
  return {
    items: [
      {
        id: "hot-invalid-date",
        source: "AIHot",
        title: "无效时间热点",
        summary: "热点摘要",
        permalink: "https://aihot.virxact.com/items/hot-invalid-date",
        publishedAt: "not-a-date",
        sourceCount: 1,
      },
    ],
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
  it("使用默认时间函数时首次挂载只刷新一次", async () => {
    const mockedTransport = transport();

    render(<AiNewsPlugin transport={mockedTransport} />);

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockedTransport.fetchSelectedItems).toHaveBeenCalledTimes(1);
    expect(mockedTransport.fetchHotTopics).toHaveBeenCalledTimes(1);
  });

  it("StrictMode 下首次挂载仍只刷新一次", async () => {
    const mockedTransport = transport();

    render(
      <StrictMode>
        <AiNewsPlugin transport={mockedTransport} />
      </StrictMode>,
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockedTransport.fetchSelectedItems).toHaveBeenCalledTimes(1);
    expect(mockedTransport.fetchHotTopics).toHaveBeenCalledTimes(1);
  });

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

  it("点击每日资讯标题时调用注入的 openLink 并阻止默认导航", async () => {
    const mockedTransport = transport();
    const openLink = vi.fn(async () => undefined);

    render(
      <AiNewsPlugin
        now={() => new Date("2026-07-12T02:30:00.000Z")}
        openLink={openLink}
        transport={mockedTransport}
      />,
    );

    const link = await screen.findByRole("link", { name: "今日高分" });
    const event = new MouseEvent("click", { bubbles: true, cancelable: true });

    link.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(openLink).toHaveBeenCalledWith("https://aihot.virxact.com/items/today-a");
  });

  it("标题链接打开失败时显示错误状态", async () => {
    const mockedTransport = transport();
    const openLink = vi.fn(async () => {
      throw new Error("open failed");
    });

    render(
      <AiNewsPlugin
        now={() => new Date("2026-07-12T02:30:00.000Z")}
        openLink={openLink}
        transport={mockedTransport}
      />,
    );

    await userEvent.click(await screen.findByRole("link", { name: "今日高分" }));

    expect(await screen.findByText("无法打开链接")).toBeInTheDocument();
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

    await act(async () => {
      await Promise.resolve();
    });
    expect(mockedTransport.fetchSelectedItems).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(300_000);
    });

    expect(mockedTransport.fetchSelectedItems).toHaveBeenCalledTimes(2);
    expect(mockedTransport.fetchHotTopics).toHaveBeenCalledTimes(2);
  });

  it("卸载后停止自动刷新", async () => {
    vi.useFakeTimers();
    const mockedTransport = transport();

    const { unmount } = render(
      <AiNewsPlugin
        now={() => new Date("2026-07-12T02:30:00.000Z")}
        refreshIntervalMs={300_000}
        transport={mockedTransport}
      />,
    );

    await act(async () => {
      await Promise.resolve();
    });

    unmount();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(300_000);
    });

    expect(mockedTransport.fetchSelectedItems).toHaveBeenCalledTimes(1);
    expect(mockedTransport.fetchHotTopics).toHaveBeenCalledTimes(1);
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

  it("有缓存时刷新显示刷新状态并保留旧结果", async () => {
    let resolveDailyRefresh!: (result: ReturnType<typeof dailyPayload>) => void;
    const mockedTransport: AiHotTransport = {
      fetchSelectedItems: vi
        .fn()
        .mockResolvedValueOnce(dailyPayload())
        .mockImplementationOnce(
          () => new Promise((resolve) => {
            resolveDailyRefresh = resolve;
          }),
        ),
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

    expect(screen.getByText("正在刷新 AI资讯...")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "今日高分" })).toBeInTheDocument();

    await act(async () => {
      resolveDailyRefresh(dailyPayload());
    });
  });

  it("热点资讯的无效时间不阻塞热点渲染", async () => {
    const mockedTransport: AiHotTransport = {
      fetchSelectedItems: vi.fn(async () => dailyPayload()),
      fetchHotTopics: vi.fn(async () => hotPayloadWithInvalidTimestamp()),
    };

    render(
      <AiNewsPlugin
        now={() => new Date("2026-07-12T02:30:00.000Z")}
        transport={mockedTransport}
      />,
    );

    await screen.findByRole("link", { name: "今日高分" });
    await userEvent.click(screen.getByRole("button", { name: "热点资讯" }));

    expect(screen.getByRole("link", { name: "无效时间热点" })).toBeInTheDocument();
    expect(screen.getByText("AIHot · 1 个来源")).toBeInTheDocument();
    expect(screen.queryByText("AIHot ·  · 1 个来源")).not.toBeInTheDocument();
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

  it("点击热点资讯标题时调用注入的 openLink 并阻止默认导航", async () => {
    const mockedTransport = transport();
    const openLink = vi.fn(async () => undefined);

    render(
      <AiNewsPlugin
        now={() => new Date("2026-07-12T02:30:00.000Z")}
        openLink={openLink}
        transport={mockedTransport}
      />,
    );

    await screen.findByRole("link", { name: "今日高分" });
    await userEvent.click(screen.getByRole("button", { name: "热点资讯" }));
    const link = screen.getByRole("link", { name: "热点 1" });
    const event = new MouseEvent("click", { bubbles: true, cancelable: true });

    link.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(openLink).toHaveBeenCalledWith("https://aihot.virxact.com/items/hot-1");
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
