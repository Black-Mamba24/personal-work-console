import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GitHubTrendingPlugin } from "./GitHubTrendingPlugin";
import type {
  GithubSummaryInput,
  GithubTrendingConfig,
  GithubTrendingTransport,
} from "./githubTrendingClient";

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

function trendingHtml(period: "weekly" | "monthly"): string {
  return [
    '<article class="Box-row">',
    '<h2><a href="/openai/codex">openai / codex</a></h2>',
    '<p class="col-9">A coding agent.</p>',
    period === "weekly"
      ? "<span>2,009 stars this week</span>"
      : "<span>33,860 stars this month</span>",
    "</article>",
  ].join("");
}

function transportFixture(
  overrides: Partial<GithubTrendingTransport> = {},
): GithubTrendingTransport {
  return {
    fetchTrending: vi.fn(async (period) => trendingHtml(period)),
    fetchReadme: vi.fn(async () => null),
    translateSummaries: vi.fn(async (_apiKey: string, items: GithubSummaryInput[]) => ({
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
      now={() => new Date("2026-07-15T01:00:00.000Z")}
      onConfigChange={overrides.onConfigChange ?? vi.fn()}
      onSettingsClose={overrides.onSettingsClose ?? vi.fn()}
      settingsOpen={overrides.settingsOpen ?? false}
      transport={overrides.transport ?? transportFixture()}
    />,
  );
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((next) => {
    resolve = next;
  });
  return { promise, resolve };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("GitHubTrendingPlugin", () => {
  it("无 Key 且无 cache 时获取两榜、跳过 README 和 DeepSeek并缓存原文", async () => {
    const transport = transportFixture();
    const onConfigChange = vi.fn();
    renderPlugin({ onConfigChange, transport });

    expect(screen.getByText("正在加载 GitHub趋势...")).toBeInTheDocument();
    expect(await screen.findByText("openai/codex")).toBeInTheDocument();
    expect(screen.getByText("A coding agent.")).toBeInTheDocument();
    expect(transport.fetchTrending).toHaveBeenCalledTimes(2);
    expect(transport.fetchReadme).not.toHaveBeenCalled();
    expect(transport.translateSummaries).not.toHaveBeenCalled();
    expect(onConfigChange).toHaveBeenCalledWith(expect.objectContaining({
      apiKey: "",
      cache: expect.objectContaining({ dateKey: "2026-07-15" }),
    }));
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

  it("visibilitychange 和 focus 合并到同一次进行中刷新", async () => {
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const pending = deferred<void>();
    const fetchTrending = vi.fn(async (period: "weekly" | "monthly") => {
      await pending.promise;
      return trendingHtml(period);
    });
    const transport = transportFixture({ fetchTrending });

    renderPlugin({ config: { apiKey: "test-deepseek-key", cache: null }, transport });
    fireEvent(document, new Event("visibilitychange"));
    fireEvent.focus(window);

    expect(fetchTrending).toHaveBeenCalledTimes(2);
    await act(async () => pending.resolve());
    await screen.findByText("openai/codex");
    expect(fetchTrending).toHaveBeenCalledTimes(2);
  });

  it("卸载后迟到结果不更新配置，且不使用定时刷新", async () => {
    const pending = deferred<void>();
    const setIntervalSpy = vi.spyOn(window, "setInterval");
    const onConfigChange = vi.fn();
    const transport = transportFixture({
      fetchTrending: vi.fn(async (period) => {
        await pending.promise;
        return trendingHtml(period);
      }),
    });
    const { unmount } = renderPlugin({
      config: { apiKey: "test-deepseek-key", cache: null },
      onConfigChange,
      transport,
    });

    unmount();
    await act(async () => pending.resolve());

    expect(onConfigChange).not.toHaveBeenCalled();
    expect(setIntervalSpy).not.toHaveBeenCalled();
  });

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

  it("外链打开失败只显示短错误并保留榜单", async () => {
    renderPlugin({
      config: validConfigFixture({ dateKey: "2026-07-15" }),
      transport: transportFixture({
        openRepository: vi.fn(async () => {
          throw new Error("system details");
        }),
      }),
    });

    await userEvent.click(screen.getByRole("link", { name: "openai/codex" }));

    expect(screen.getByText("打开 GitHub 仓库失败")).toBeInTheDocument();
    expect(screen.getByText("openai/codex")).toBeInTheDocument();
  });

  it("设置视图固定显示模型并使用密码输入", () => {
    renderPlugin({
      config: { apiKey: "test-deepseek-key", cache: null },
      settingsOpen: true,
    });

    expect(screen.getByText("DeepSeek V4")).toBeInTheDocument();
    expect(screen.getByLabelText("DeepSeek API Key（可选）")).toHaveAttribute("type", "password");
    expect(screen.getByText("配置后生成中文简介；不配置则显示 GitHub 原文。")).toBeInTheDocument();
    expect(screen.getByText("已输入 17 个字符")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /显示|隐藏/ })).not.toBeInTheDocument();
  });

  it("未提交返回不保存", async () => {
    const onConfigChange = vi.fn();
    const onSettingsClose = vi.fn();
    renderPlugin({
      config: { apiKey: "test-deepseek-key", cache: null },
      onConfigChange,
      onSettingsClose,
      settingsOpen: true,
    });

    await userEvent.clear(screen.getByLabelText("DeepSeek API Key（可选）"));
    await userEvent.click(screen.getByRole("button", { name: "返回榜单" }));

    expect(onConfigChange).not.toHaveBeenCalled();
    expect(onSettingsClose).toHaveBeenCalledTimes(1);
  });

  it("清空 Key 时使当天中文 cache 失效并立即刷新原文", async () => {
    const onConfigChange = vi.fn();
    const transport = transportFixture();
    const config = validConfigFixture({ dateKey: "2026-07-15" });
    renderPlugin({ config, onConfigChange, settingsOpen: true, transport });

    await userEvent.clear(screen.getByLabelText("DeepSeek API Key（可选）"));
    await userEvent.click(screen.getByRole("button", { name: "保存" }));

    expect(onConfigChange.mock.calls[0][0]).toEqual({ apiKey: "", cache: null });
    await waitFor(() => expect(transport.fetchTrending).toHaveBeenCalledTimes(2));
  });

  it("保存非空 Key 后当天无 cache 立即刷新", async () => {
    const onConfigChange = vi.fn();
    const transport = transportFixture();
    renderPlugin({
      config: { apiKey: "", cache: null },
      onConfigChange,
      settingsOpen: true,
      transport,
    });

    await userEvent.type(screen.getByLabelText("DeepSeek API Key（可选）"), " new-key ");
    await userEvent.click(screen.getByRole("button", { name: "保存" }));

    expect(onConfigChange.mock.calls[0][0]).toEqual({ apiKey: "new-key", cache: null });
    await waitFor(() => expect(transport.fetchTrending).toHaveBeenCalledTimes(2));
  });

  it("从空 Key 保存非空 Key 时使当天英文 cache 失效并立即刷新", async () => {
    const onConfigChange = vi.fn();
    const transport = transportFixture();
    const config = validConfigFixture({ dateKey: "2026-07-15" });
    config.apiKey = "";
    config.cache!.weekly[0].summary = "A coding agent.";
    config.cache!.monthly[0].summary = "A coding agent.";
    renderPlugin({ config, onConfigChange, settingsOpen: true, transport });

    await userEvent.type(screen.getByLabelText("DeepSeek API Key（可选）"), "new-key");
    await userEvent.click(screen.getByRole("button", { name: "保存" }));

    expect(onConfigChange.mock.calls[0][0]).toEqual({ apiKey: "new-key", cache: null });
    await waitFor(() => expect(transport.fetchTrending).toHaveBeenCalledTimes(2));
  });

  it("更换非空 Key 时使当天 cache 失效并立即刷新", async () => {
    const onConfigChange = vi.fn();
    const transport = transportFixture();
    const config = validConfigFixture({ dateKey: "2026-07-15" });
    renderPlugin({ config, onConfigChange, settingsOpen: true, transport });

    const apiKeyInput = screen.getByLabelText("DeepSeek API Key（可选）");
    await userEvent.clear(apiKeyInput);
    await userEvent.type(apiKeyInput, "replacement-key");
    await userEvent.click(screen.getByRole("button", { name: "保存" }));

    expect(onConfigChange.mock.calls[0][0]).toEqual({
      apiKey: "replacement-key",
      cache: null,
    });
    await waitFor(() => expect(transport.fetchTrending).toHaveBeenCalledTimes(2));
  });

  it("保存相同 Key 时继续复用当天 cache", async () => {
    const onConfigChange = vi.fn();
    const transport = transportFixture();
    const config = validConfigFixture({ dateKey: "2026-07-15" });
    renderPlugin({ config, onConfigChange, settingsOpen: true, transport });

    await userEvent.click(screen.getByRole("button", { name: "保存" }));

    expect(onConfigChange).toHaveBeenCalledWith(config);
    expect(transport.fetchTrending).not.toHaveBeenCalled();
  });
});
