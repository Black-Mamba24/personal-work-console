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
      score: count - index,
    })),
    hasNext: false,
    nextCursor: null,
  };
}

function transport(): AiHotTransport {
  return {
    fetchSelectedItems: vi.fn(async ({ since }) =>
      since === "2026-07-10T16:00:00.000Z" ? dailyPayload() : hotPayload()),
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

    expect(mockedTransport.fetchSelectedItems).toHaveBeenCalledTimes(2);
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

    expect(mockedTransport.fetchSelectedItems).toHaveBeenCalledTimes(2);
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
    expect(mockedTransport.fetchSelectedItems).toHaveBeenCalledTimes(2);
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
    expect(mockedTransport.fetchSelectedItems).toHaveBeenCalledTimes(2);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(300_000);
    });

    expect(mockedTransport.fetchSelectedItems).toHaveBeenCalledTimes(4);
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

    expect(mockedTransport.fetchSelectedItems).toHaveBeenCalledTimes(2);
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

    expect(mockedTransport.fetchSelectedItems).toHaveBeenCalledTimes(3);
    expect(mockedTransport.fetchSelectedItems).toHaveBeenNthCalledWith(3, {
      since: "2026-07-05T16:00:00.000Z",
      take: 100,
    });
  });

  it("有缓存时刷新失败保留上次结果", async () => {
    const mockedTransport: AiHotTransport = {
      fetchSelectedItems: vi
        .fn()
        .mockResolvedValueOnce(dailyPayload())
        .mockResolvedValueOnce(hotPayload())
        .mockRejectedValueOnce(new Error("network down")),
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
        .mockResolvedValueOnce(hotPayload())
        .mockImplementationOnce(
          () => new Promise((resolve) => {
            resolveDailyRefresh = resolve;
          }),
        ),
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

  it("每日资讯和热点资讯使用同一个分段控件", async () => {
    const mockedTransport = transport();

    render(
      <AiNewsPlugin
        now={() => new Date("2026-07-12T02:30:00.000Z")}
        transport={mockedTransport}
      />,
    );

    await screen.findByRole("link", { name: "今日高分" });

    const segmented = screen.getByRole("group", { name: "AI资讯分类" });
    expect(segmented).toHaveClass("ai-news__segmented");
    expect(within(segmented).getByRole("button", { name: "每日资讯" })).toHaveClass(
      "ai-news__segment--active",
    );
  });

  it("刷新操作只显示图标并保留可访问名称", async () => {
    const mockedTransport = transport();

    render(
      <AiNewsPlugin
        now={() => new Date("2026-07-12T02:30:00.000Z")}
        transport={mockedTransport}
      />,
    );

    await screen.findByRole("link", { name: "今日高分" });

    const button = screen.getByRole("button", { name: "刷新AI资讯" });
    expect(button).toHaveAttribute("title", "刷新AI资讯");
    expect(button).toHaveTextContent("");
    expect(button.querySelector("svg")).not.toBeNull();
  });

  it("热点资讯最多展示 10 条且不显示分页", async () => {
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
    expect(screen.getAllByRole("listitem")).toHaveLength(10);
    expect(screen.queryByRole("navigation", { name: "热点资讯分页" })).not.toBeInTheDocument();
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
      fetchSelectedItems: vi
        .fn()
        .mockRejectedValueOnce(new Error("HTTP 500"))
        .mockResolvedValueOnce(hotPayload()),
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
