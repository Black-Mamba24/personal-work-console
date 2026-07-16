import { createRef, type ComponentProps, type ReactNode, type Ref } from "react";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { createEmptyAppState } from "@pwc/storage";
import { addOrRestorePlugin } from "@pwc/workbench-core";
import { createQrDataUrl, decodeQrFromImageData } from "../plugins/qr/qrTools";
import { WorkbenchPage } from "./WorkbenchPage";
import type { HealthReminderRuntimeSnapshot, PlatformBridge } from "../app/platform";

const gridLayoutProps = vi.hoisted(() => ({
  current: null as Record<string, unknown> | null,
}));

const gridLayoutEntrypoint = vi.hoisted(() => ({
  current: null as "legacy" | "v2" | null,
}));

const resizeObserverState = vi.hoisted(() => ({
  callback: null as ResizeObserverCallback | null,
  disconnect: vi.fn(),
  observe: vi.fn(),
}));

const aiNewsRenderMock = vi.hoisted(() => vi.fn());
const aiNewsUnmountMock = vi.hoisted(() => vi.fn());
const githubTrendingPropsMock = vi.hoisted(() => vi.fn());

vi.mock("../plugins/ai-news/AiNewsPlugin", async () => {
  const React = await vi.importActual<typeof import("react")>("react");

  return {
    AiNewsPlugin: () => {
      React.useEffect(() => () => {
        aiNewsUnmountMock();
      }, []);
      aiNewsRenderMock();
      return <div>AI资讯测试组件</div>;
    },
  };
});

vi.mock("../plugins/github-trending/GitHubTrendingPlugin", () => ({
  GitHubTrendingPlugin: (props: Record<string, unknown>) => {
    githubTrendingPropsMock(props);
    return <div>GitHub趋势测试组件</div>;
  },
}));

vi.mock("../plugins/qr/qrTools", async () => {
  const actual = await vi.importActual<typeof import("../plugins/qr/qrTools")>("../plugins/qr/qrTools");

  return {
    ...actual,
    createQrDataUrl: vi.fn(),
    decodeQrFromImageData: vi.fn(),
  };
});

vi.mock("react-grid-layout", () => ({
  default: ({ children, ...props }: ComponentProps<"div"> & { children?: ReactNode }) => {
    gridLayoutEntrypoint.current = "v2";
    gridLayoutProps.current = props;
    return <div data-testid="grid-layout">{children}</div>;
  },
}));

vi.mock("react-grid-layout/legacy", () => ({
  default: ({ children, ...props }: ComponentProps<"div"> & { children?: ReactNode }) => {
    gridLayoutEntrypoint.current = "legacy";
    gridLayoutProps.current = props;
    return <div data-testid="grid-layout">{children}</div>;
  },
}));

const createQrDataUrlMock = vi.mocked(createQrDataUrl);
const decodeQrFromImageDataMock = vi.mocked(decodeQrFromImageData);
const appCssPath = ["src/app/app.css", "apps/desktop/src/app/app.css"]
  .map((path) => resolve(process.cwd(), path))
  .find(existsSync);

if (!appCssPath) {
  throw new Error("找不到 app.css");
}

const appCss = readFileSync(appCssPath, "utf8");

function bridge(overrides: Partial<PlatformBridge> = {}): PlatformBridge {
  return {
    loadAppState: vi.fn(async () => createEmptyAppState("2026-07-09T00:00:00.000Z")),
    saveAppState: vi.fn(async () => undefined),
    getDataFilePath: vi.fn(async () => "/tmp/personal-work-console/app-state.json"),
    getNotificationPermissionStatus: vi.fn(async () => "granted" as const),
    requestNotificationPermission: vi.fn(async () => "granted" as const),
    syncHealthReminderRules: vi.fn(async () => undefined),
    takeHealthReminderRuntimeSnapshot: vi.fn(async () => ({
      version: 0,
      rules: [],
      notificationsSentDelta: 0,
      notificationFailuresDelta: 0,
      foregroundAlerts: [],
      runtimeError: null,
    })),
    clearHealthReminderRuntimeError: vi.fn(async () => undefined),
    readClipboardImage: vi.fn(async () => null),
    syncHealthReminderWindowState: vi.fn(async () => undefined),
    writeClipboard: vi.fn(async () => undefined),
    ...overrides,
  };
}

async function addPluginByName(name: string) {
  const toolbar = await screen.findByRole("banner");
  await waitFor(() =>
    expect(within(toolbar).getByRole("button", { name: "打开插件库" })).toBeEnabled(),
  );
  await userEvent.click(within(toolbar).getByRole("button", { name: "打开插件库" }));
  await userEvent.click(screen.getByRole("button", { name: `添加 ${name}` }));
  await userEvent.click(screen.getByRole("button", { name: "关闭插件库" }));
}

async function addJsonPlugin() {
  await addPluginByName("JSON 工具");
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((nextResolve) => {
    resolve = nextResolve;
  });

  return { promise, resolve };
}

function getLatestSavedState(saveAppState: ReturnType<typeof vi.fn>) {
  const saveCalls = saveAppState.mock.calls as unknown as Array<[ReturnType<typeof createEmptyAppState>]>;
  const latestCall = saveCalls[saveCalls.length - 1];

  if (!latestCall) {
    throw new Error("缺少保存状态");
  }

  return latestCall[0];
}

function getLatestGithubTrendingProps() {
  const calls = githubTrendingPropsMock.mock.calls;
  return calls[calls.length - 1]?.[0] as Record<string, unknown> | undefined;
}

function stateWithIntervalReminder(
  patch: Partial<ReturnType<typeof createEmptyAppState>["healthReminderRules"][number]> = {},
) {
  const state = createEmptyAppState("2026-07-10T09:00:00.000Z");
  const withPlugin = addOrRestorePlugin(state, "health-reminder", "2026-07-10T09:00:00.000Z");
  withPlugin.healthReminderRules = [{
    id: "rule-1",
    pluginInstanceId: "health-reminder-main",
    enabled: true,
    mode: "interval",
    title: "站起来",
    message: "喝水走动",
    intervalMinutes: 45,
    fixedTime: null,
    lastTriggeredAt: null,
    nextTriggerAt: "2026-07-10T10:45:00.000Z",
    createdAt: "2026-07-10T09:00:00.000Z",
    updatedAt: "2026-07-10T09:00:00.000Z",
    ...patch,
  }];
  return withPlugin;
}

class MockFileReader {
  result: string | ArrayBuffer | null = null;
  private listeners = new Map<string, Set<() => void>>();

  addEventListener(type: string, listener: () => void) {
    const current = this.listeners.get(type) ?? new Set<() => void>();
    current.add(listener);
    this.listeners.set(type, current);
  }

  readAsDataURL() {
    this.result = "data:image/png;base64,mock-qr";
    queueMicrotask(() => {
      this.listeners.get("load")?.forEach((listener) => listener());
    });
  }
}

class MockImage {
  naturalWidth = 120;
  naturalHeight = 120;
  private listeners = new Map<string, Set<() => void>>();

  addEventListener(type: string, listener: () => void) {
    const current = this.listeners.get(type) ?? new Set<() => void>();
    current.add(listener);
    this.listeners.set(type, current);
  }

  set src(_value: string) {
    queueMicrotask(() => {
      this.listeners.get("load")?.forEach((listener) => listener());
    });
  }
}

const qrImageData = {
  data: new Uint8ClampedArray(4),
  width: 120,
  height: 120,
} as ImageData;

const qrCanvasContext = {
  drawImage: vi.fn(),
  getImageData: vi.fn(() => qrImageData),
};

describe("WorkbenchPage", () => {
  it("使用花生桌面作为可见品牌", async () => {
    render(<WorkbenchPage platform={bridge()} />);

    expect(await screen.findByRole("heading", { name: "花生桌面" })).toBeInTheDocument();
    expect(screen.queryByText("Personal Work Console")).not.toBeInTheDocument();
  });

  it("不再展示顶部副文案和健康卡片标题栏下一条提醒", async () => {
    render(
      <WorkbenchPage
        platform={bridge({ loadAppState: vi.fn(async () => stateWithIntervalReminder()) })}
      />,
    );

    expect(await screen.findByRole("heading", { name: "花生桌面" })).toBeInTheDocument();
    expect(screen.getByTestId("health-reminder-main-drag-zone"))
      .toHaveTextContent("支持定时、间隔提醒");
    expect(screen.queryByText("本地工作台 · macOS")).not.toBeInTheDocument();
    expect(screen.queryByText(/下一次 .* · 站起来/)).not.toBeInTheDocument();
  });

  it("状态加载失败时展示错误且允许重试", async () => {
    const loadAppState = vi
      .fn()
      .mockRejectedValueOnce(new Error("invalid app state"))
      .mockResolvedValueOnce(createEmptyAppState("2026-07-10T00:00:00.000Z"));
    const saveAppState = vi.fn(async () => undefined);

    render(<WorkbenchPage platform={bridge({ loadAppState, saveAppState })} />);

    expect(await screen.findByRole("alert")).toHaveTextContent("无法读取本地工作台数据");
    expect(saveAppState).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "重试加载" }));

    expect(await screen.findByText("还没有工具在工作台上")).toBeInTheDocument();
    expect(loadAppState).toHaveBeenCalledTimes(2);
    expect(saveAppState).not.toHaveBeenCalled();
  });

  it("保存失败时展示错误并用最新状态重试", async () => {
    const retrySave = deferred<void>();
    const saveAppState = vi
      .fn()
      .mockRejectedValueOnce(new Error("disk full"))
      .mockRejectedValueOnce(new Error("disk full"))
      .mockImplementationOnce(() => retrySave.promise);

    render(<WorkbenchPage platform={bridge({ saveAppState })} />);

    await userEvent.click(await screen.findByRole("button", { name: "打开插件库" }));
    await userEvent.click(screen.getByRole("button", { name: "添加 JSON 工具" }));
    await userEvent.click(screen.getByRole("button", { name: "关闭插件库" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("更改尚未保存");
    await userEvent.click(screen.getByRole("button", { name: "打开插件库" }));
    await userEvent.click(screen.getByRole("button", { name: "添加 二维码生成器" }));
    await userEvent.click(screen.getByRole("button", { name: "关闭插件库" }));
    await waitFor(() => expect(saveAppState).toHaveBeenCalledTimes(2));

    await userEvent.click(screen.getByRole("button", { name: "重试保存" }));
    await waitFor(() => expect(saveAppState).toHaveBeenCalledTimes(3));

    expect(screen.getByRole("alert")).toHaveTextContent("更改尚未保存");
    expect(screen.queryByText("已保存")).not.toBeInTheDocument();
    expect(saveAppState.mock.calls[2]?.[0].pluginInstances).toHaveLength(2);

    retrySave.resolve(undefined);

    await waitFor(() => expect(screen.queryByText("更改尚未保存")).not.toBeInTheDocument());
    expect(await screen.findByRole("status")).toHaveTextContent("已保存");
  });

  it("启动时先跳过错过提醒再同步完整规则", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-10T10:00:00.000Z"));

    try {
      const initialState = stateWithIntervalReminder({
        intervalMinutes: 1,
        nextTriggerAt: "2026-07-10T09:59:00.000Z",
      });
      const syncHealthReminderRules = vi.fn<PlatformBridge["syncHealthReminderRules"]>(
        async () => undefined,
      );

      render(<WorkbenchPage platform={bridge({
        loadAppState: vi.fn(async () => initialState),
        syncHealthReminderRules,
      })} />);

      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(syncHealthReminderRules).toHaveBeenCalledTimes(1);
      const [version, rules] = syncHealthReminderRules.mock.calls[0];
      expect(version).toBe(1);
      expect(rules[0].nextTriggerAt).toBe("2026-07-10T10:01:00.000Z");
    } finally {
      vi.useRealTimers();
    }
  });

  it("匹配版本快照只合并运行时字段和一次诊断增量", async () => {
    vi.useFakeTimers();

    try {
      const initialState = stateWithIntervalReminder();
      const runtimeRule = {
        ...initialState.healthReminderRules[0],
        lastTriggeredAt: "2026-07-10T10:45:00.000Z",
        nextTriggerAt: "2026-07-10T11:30:00.000Z",
      };
      const takeHealthReminderRuntimeSnapshot = vi.fn()
        .mockResolvedValueOnce({
          version: 1,
          rules: [runtimeRule],
          notificationsSentDelta: 1,
          notificationFailuresDelta: 0,
          foregroundAlerts: [],
          runtimeError: null,
        })
        .mockResolvedValue({
          version: 1,
          rules: [runtimeRule],
          notificationsSentDelta: 0,
          notificationFailuresDelta: 0,
          foregroundAlerts: [],
          runtimeError: null,
        });
      const saveAppState = vi.fn(async () => undefined);

      render(<WorkbenchPage platform={bridge({
        loadAppState: vi.fn(async () => initialState),
        saveAppState,
        takeHealthReminderRuntimeSnapshot,
      })} />);

      await act(async () => vi.advanceTimersByTimeAsync(5_000));
      expect(saveAppState).toHaveBeenCalled();

      expect(getLatestSavedState(saveAppState).diagnostics.healthNotificationsSent).toBe(1);
      expect(getLatestSavedState(saveAppState).healthReminderRules[0]).toMatchObject({
        lastTriggeredAt: "2026-07-10T10:45:00.000Z",
        nextTriggerAt: "2026-07-10T11:30:00.000Z",
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("旧版本快照不覆盖编辑后的规则并重新同步最新版本", async () => {
    const initialState = stateWithIntervalReminder();
    const syncHealthReminderRules = vi.fn<PlatformBridge["syncHealthReminderRules"]>(
      async () => undefined,
    );
    const takeHealthReminderRuntimeSnapshot = vi.fn(async () => ({
      version: 1,
      rules: [{ ...initialState.healthReminderRules[0], title: "旧标题" }],
      notificationsSentDelta: 0,
      notificationFailuresDelta: 0,
      foregroundAlerts: [],
      runtimeError: null,
    }));

    render(<WorkbenchPage platform={bridge({
      loadAppState: vi.fn(async () => initialState),
      syncHealthReminderRules,
      takeHealthReminderRuntimeSnapshot,
    })} />);

    await userEvent.click(await screen.findByRole("button", { name: "编辑 站起来" }));
    await userEvent.clear(screen.getByLabelText("提醒标题"));
    await userEvent.type(screen.getByLabelText("提醒标题"), "新标题");
    await userEvent.click(screen.getByRole("button", { name: "保存提醒" }));
    fireEvent(document, new Event("visibilitychange"));

    await waitFor(() => expect(syncHealthReminderRules).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(syncHealthReminderRules).toHaveBeenLastCalledWith(
      2,
      expect.arrayContaining([expect.objectContaining({ title: "新标题" })]),
    ));
    expect(await screen.findByText("新标题")).toBeInTheDocument();
    expect(screen.queryByText("旧标题")).not.toBeInTheDocument();
  });

  it("调度同步失败时保留用户编辑并在五秒后重试最新规则", async () => {
    vi.useFakeTimers();

    try {
      const syncHealthReminderRules = vi.fn<PlatformBridge["syncHealthReminderRules"]>()
        .mockRejectedValueOnce(new Error("initial sync failed"))
        .mockRejectedValueOnce(new Error("edit sync failed"))
        .mockResolvedValue(undefined);
      const saveAppState = vi.fn(async () => undefined);
      const initialState = addOrRestorePlugin(
        createEmptyAppState("2026-07-11T09:00:00.000Z"),
        "health-reminder",
        "2026-07-11T09:00:00.000Z",
      );

      render(<WorkbenchPage platform={bridge({
        loadAppState: vi.fn(async () => initialState),
        syncHealthReminderRules,
        saveAppState,
      })} />);

      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "新增提醒" }));
      });
      await act(async () => {
        fireEvent.change(screen.getByLabelText("提醒标题"), { target: { value: "喝水" } });
        fireEvent.change(screen.getByLabelText("提醒文案"), { target: { value: "现在喝水" } });
        fireEvent.change(screen.getByLabelText("间隔分钟数"), { target: { value: "1" } });
        fireEvent.click(screen.getByRole("button", { name: "保存提醒" }));
      });

      expect(saveAppState).toHaveBeenCalled();
      expect(screen.getByText("喝水")).toBeInTheDocument();
      expect(screen.getByRole("alert")).toHaveTextContent("提醒调度同步失败");
      await act(async () => vi.advanceTimersByTimeAsync(5_000));
      expect(syncHealthReminderRules).toHaveBeenLastCalledWith(
        2,
        expect.arrayContaining([expect.objectContaining({ title: "喝水" })]),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("恢复可见时立即读取原生快照且不会并发读取", async () => {
    const pending = deferred<HealthReminderRuntimeSnapshot>();
    const takeHealthReminderRuntimeSnapshot = vi.fn(() => pending.promise);

    render(<WorkbenchPage platform={bridge({ takeHealthReminderRuntimeSnapshot })} />);

    await waitFor(() => expect(takeHealthReminderRuntimeSnapshot).not.toHaveBeenCalled());
    fireEvent(document, new Event("visibilitychange"));
    fireEvent(document, new Event("visibilitychange"));
    await waitFor(() => expect(takeHealthReminderRuntimeSnapshot).toHaveBeenCalledTimes(1));
    pending.resolve({
      version: 1,
      rules: [],
      notificationsSentDelta: 0,
      notificationFailuresDelta: 0,
      foregroundAlerts: [],
      runtimeError: null,
    });
  });

  it("原生前台提醒事件显示应用内提醒", async () => {
    const initialState = stateWithIntervalReminder();
    const syncHealthReminderRules = vi.fn<PlatformBridge["syncHealthReminderRules"]>(
      async () => undefined,
    );
    const takeHealthReminderRuntimeSnapshot = vi.fn(async () => ({
      version: 1,
      rules: initialState.healthReminderRules,
      notificationsSentDelta: 1,
      notificationFailuresDelta: 0,
      foregroundAlerts: [{
        ruleId: "rule-1",
        title: "2",
        message: "3",
        triggeredAt: "2026-07-11T10:00:00.000Z",
      }],
      runtimeError: null,
    }));

    render(<WorkbenchPage platform={bridge({
      loadAppState: vi.fn(async () => initialState),
      syncHealthReminderRules,
      takeHealthReminderRuntimeSnapshot,
    })} />);

    await waitFor(() => expect(syncHealthReminderRules).toHaveBeenCalled());
    fireEvent(document, new Event("visibilitychange"));

    const reminder = await screen.findByRole("status");
    expect(reminder).toHaveTextContent("健康提醒");
    expect(within(reminder).getByText("2")).toBeInTheDocument();
    expect(within(reminder).getByText("3")).toBeInTheDocument();
    expect(reminder).toHaveClass("health-foreground-toast");
    expect(appCss).toContain("width: clamp(280px, 28vw, 360px)");
    expect(appCss).toContain("max-width: calc(100vw - 48px)");
  });

  it("健康提醒顶部工具行使用紧凑高度", () => {
    expect(appCss).toMatch(/\.health-reminder__toolbar\s*{[^}]*min-height:\s*26px;[^}]*padding-bottom:\s*0;/s);
    expect(appCss).toMatch(/\.health-reminder__toolbar \.secondary-button\s*{[^}]*height:\s*26px;[^}]*min-height:\s*26px;[^}]*padding:\s*0 10px;/s);
  });

  it("同步窗口前台可见状态到原生调度器", async () => {
    const syncHealthReminderWindowState = vi.fn(async () => undefined);
    const hasFocus = vi.spyOn(document, "hasFocus").mockReturnValue(true);

    render(<WorkbenchPage platform={bridge({ syncHealthReminderWindowState })} />);

    await waitFor(() => expect(syncHealthReminderWindowState).toHaveBeenCalledWith(true));

    hasFocus.mockReturnValue(false);
    fireEvent(window, new Event("blur"));

    await waitFor(() => expect(syncHealthReminderWindowState).toHaveBeenCalledWith(false));
  });

  it("原生快照读取失败时显示可见错误", async () => {
    const takeHealthReminderRuntimeSnapshot = vi.fn(async () => {
      throw new Error("snapshot failed");
    });

    render(<WorkbenchPage platform={bridge({ takeHealthReminderRuntimeSnapshot })} />);
    await waitFor(() =>
      expect(
        within(screen.getByRole("banner")).getByRole("button", { name: "打开插件库" }),
      ).toBeEnabled(),
    );
    fireEvent(document, new Event("visibilitychange"));

    expect(await screen.findByRole("alert")).toHaveTextContent("无法读取提醒调度状态");
  });

  it("通知权限重新允许时同时清除原生运行时错误", async () => {
    const clearHealthReminderRuntimeError = vi.fn(async () => undefined);

    render(<WorkbenchPage platform={bridge({
      loadAppState: vi.fn(async () => stateWithIntervalReminder()),
      getNotificationPermissionStatus: vi.fn(async () => "prompt" as const),
      requestNotificationPermission: vi.fn(async () => "granted" as const),
      clearHealthReminderRuntimeError,
    })} />);

    await userEvent.click(await screen.findByRole("button", { name: "开启通知" }));
    await waitFor(() => expect(clearHealthReminderRuntimeError).toHaveBeenCalledTimes(1));
  });

  it("通知权限不可用时，健康提醒插件展示明确提示", async () => {
    const initialState = createEmptyAppState("2026-07-09T09:00:00.000Z");
    initialState.pluginInstances = [
      {
        instanceId: "health-reminder-main",
        pluginId: "health-reminder",
        title: "健康提醒",
        enabled: true,
        visibleOnWorkbench: true,
        config: {},
        lastLayout: {
          instanceId: "health-reminder-main",
          locked: false,
          x: 0,
          y: 0,
          w: 4,
          h: 3,
          minW: 3,
          minH: 2,
          maxW: 8,
          maxH: 8,
        },
        createdAt: "2026-07-09T09:00:00.000Z",
        updatedAt: "2026-07-09T09:00:00.000Z",
      },
    ];
    initialState.layout = [
      {
        instanceId: "health-reminder-main",
        locked: false,
        x: 0,
        y: 0,
        w: 4,
        h: 3,
        minW: 3,
        minH: 2,
        maxW: 8,
        maxH: 8,
      },
    ];

    render(
      <WorkbenchPage
        platform={bridge({
          loadAppState: vi.fn(async () => initialState),
          getNotificationPermissionStatus: vi.fn(
            async (): Promise<"denied"> => "denied",
          ),
        })}
      />,
    );

    expect(await screen.findByText("通知权限不可用")).toBeInTheDocument();
    expect(
      screen.getByText("请在系统设置 > 通知中允许花生桌面发送通知。"),
    ).toBeInTheDocument();
  });

  it("加载完成前不能打开插件库，完成后才可以继续操作", async () => {
    const pendingState = deferred<ReturnType<typeof createEmptyAppState> | null>();
    const platform = bridge({
      loadAppState: vi.fn(async () => pendingState.promise),
    });

    render(<WorkbenchPage platform={platform} />);

    const openDrawerButton = within(screen.getByRole("banner")).getByRole("button", {
      name: "打开插件库",
    });

    expect(openDrawerButton).toBeDisabled();
    expect(screen.queryByRole("dialog", { name: "插件库" })).not.toBeInTheDocument();

    await userEvent.click(openDrawerButton);

    expect(screen.queryByRole("dialog", { name: "插件库" })).not.toBeInTheDocument();

    pendingState.resolve(createEmptyAppState("2026-07-09T00:00:00.000Z"));

    await waitFor(() => expect(openDrawerButton).toBeEnabled());

    await userEvent.click(openDrawerButton);
    await userEvent.click(screen.getByRole("button", { name: "添加 JSON 工具" }));

    expect(screen.getByLabelText("工作台")).toHaveTextContent("JSON 工具");
  });

  it("插件库默认收起，打开后可以添加 JSON 工具", async () => {
    render(<WorkbenchPage platform={bridge()} />);

    expect(screen.queryByRole("dialog", { name: "插件库" })).not.toBeInTheDocument();
    await userEvent.click(await screen.findByRole("button", { name: "打开插件库" }));
    await userEvent.click(screen.getByRole("button", { name: "添加 JSON 工具" }));

    expect(screen.getByLabelText("工作台")).toHaveTextContent("JSON 工具");
  });

  it("空工作台引导文案包含 GitHub趋势", async () => {
    render(<WorkbenchPage platform={bridge()} />);

    expect(await screen.findByText("从插件库添加健康提醒、JSON 工具、二维码生成器、AI资讯或 GitHub趋势。"))
      .toBeInTheDocument();
  });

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

  it("插件库可添加 GitHub趋势，添加后传入空配置", async () => {
    githubTrendingPropsMock.mockClear();
    render(<WorkbenchPage platform={bridge()} />);

    await userEvent.click(await screen.findByRole("button", { name: "打开插件库" }));
    expect(screen.getByRole("button", { name: "添加 GitHub趋势" })).toBeInTheDocument();
    expect(githubTrendingPropsMock).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "添加 GitHub趋势" }));
    await userEvent.click(screen.getByRole("button", { name: "关闭插件库" }));

    expect(screen.getByText("GitHub趋势测试组件")).toBeInTheDocument();
    expect(getLatestGithubTrendingProps()).toMatchObject({ config: {} });
  });

  it("移除 AI资讯 后卸载插件组件并回到可恢复状态", async () => {
    aiNewsRenderMock.mockClear();
    aiNewsUnmountMock.mockClear();

    render(<WorkbenchPage platform={bridge()} />);

    await userEvent.click(await screen.findByRole("button", { name: "打开插件库" }));
    await userEvent.click(screen.getByRole("button", { name: "添加 AI资讯" }));
    await userEvent.click(screen.getByRole("button", { name: "关闭插件库" }));

    expect(screen.getByText("AI资讯测试组件")).toBeInTheDocument();
    const renderCountAfterAdd = aiNewsRenderMock.mock.calls.length;

    await userEvent.click(screen.getByRole("button", { name: "从工作台移除 AI资讯" }));

    await waitFor(() => expect(aiNewsUnmountMock).toHaveBeenCalledTimes(1));
    expect(screen.queryByText("AI资讯测试组件")).not.toBeInTheDocument();

    await userEvent.click(within(screen.getByRole("banner")).getByRole("button", { name: "打开插件库" }));

    await userEvent.click(screen.getByRole("button", { name: "添加 AI资讯" }));

    expect(screen.getByText("AI资讯测试组件")).toBeInTheDocument();
    expect(aiNewsRenderMock.mock.calls.length).toBeGreaterThan(renderCountAfterAdd);
  });

  it("已添加插件不会重复添加第二个实例", async () => {
    render(<WorkbenchPage platform={bridge()} />);

    await userEvent.click(await screen.findByRole("button", { name: "打开插件库" }));
    await userEvent.click(screen.getByRole("button", { name: "添加 JSON 工具" }));

    expect(screen.getByRole("button", { name: "JSON 工具已添加" })).toBeDisabled();
  });

  it("按卡片锁定状态配置网格且只有标题区可以拖动", async () => {
    render(<WorkbenchPage platform={bridge()} />);
    await addJsonPlugin();

    expect(gridLayoutEntrypoint.current).toBe("legacy");
    expect(gridLayoutProps.current?.isDraggable).toBe(true);
    expect(gridLayoutProps.current?.isResizable).toBe(true);
    expect(gridLayoutProps.current?.draggableHandle).toBe(".plugin-card__drag-zone");
    expect(gridLayoutProps.current?.draggableCancel).toBeUndefined();
    expect(gridLayoutProps.current?.layout).toEqual([
      expect.objectContaining({ i: "json-tools-main", static: false }),
    ]);
    expect(screen.getByTestId("json-tools-main-drag-zone")).toHaveClass(
      "plugin-card__drag-zone--unlocked",
    );
    expect(screen.getByLabelText("JSON 输入")).not.toHaveClass("plugin-card__drag-zone");
  });

  it("锁定卡片后禁止移动和缩放并持久化", async () => {
    const saveAppState = vi.fn(async () => undefined);
    render(<WorkbenchPage platform={bridge({ saveAppState })} />);
    await addJsonPlugin();

    await userEvent.click(screen.getByRole("button", { name: "锁定 JSON 工具" }));

    expect(gridLayoutProps.current?.layout).toEqual([
      expect.objectContaining({ i: "json-tools-main", static: true }),
    ]);
    expect(getLatestSavedState(saveAppState).layout[0].locked).toBe(true);
    expect(screen.getByRole("button", { name: "解锁 JSON 工具" })).toHaveAttribute(
      "title",
      "解锁插件",
    );
  });

  it("拖动锁定标题区超过阈值时只让锁图标闪烁", async () => {
    render(<WorkbenchPage platform={bridge()} />);
    await addJsonPlugin();
    await userEvent.click(screen.getByRole("button", { name: "锁定 JSON 工具" }));

    const zone = screen.getByTestId("json-tools-main-drag-zone");
    fireEvent.pointerDown(zone, { button: 0, clientX: 10, clientY: 10, pointerId: 1 });
    fireEvent.pointerMove(zone, { clientX: 13, clientY: 10, pointerId: 1 });
    expect(screen.getByRole("button", { name: "解锁 JSON 工具" })).not.toHaveClass(
      "icon-button--lock-feedback",
    );

    fireEvent.pointerMove(zone, { clientX: 15, clientY: 10, pointerId: 1 });
    expect(screen.getByRole("button", { name: "解锁 JSON 工具" })).toHaveClass(
      "icon-button--lock-feedback",
    );
    expect(screen.getByLabelText("JSON 工具卡片")).not.toHaveClass("plugin-card--shaking");
  });

  it("锁定反馈期间移除并恢复插件不会残留闪烁状态", async () => {
    render(<WorkbenchPage platform={bridge()} />);
    await addJsonPlugin();
    await userEvent.click(screen.getByRole("button", { name: "锁定 JSON 工具" }));

    const zone = screen.getByTestId("json-tools-main-drag-zone");
    fireEvent.pointerDown(zone, { button: 0, clientX: 10, clientY: 10, pointerId: 1 });
    fireEvent.pointerMove(zone, { clientX: 15, clientY: 10, pointerId: 1 });
    expect(screen.getByRole("button", { name: "解锁 JSON 工具" })).toHaveClass(
      "icon-button--lock-feedback",
    );

    await userEvent.click(screen.getByRole("button", { name: "从工作台移除 JSON 工具" }));
    await userEvent.click(within(screen.getByRole("banner")).getByRole("button", {
      name: "打开插件库",
    }));
    await userEvent.click(screen.getByRole("button", { name: "添加 JSON 工具" }));

    expect(screen.getByRole("button", { name: "解锁 JSON 工具" })).not.toHaveClass(
      "icon-button--lock-feedback",
    );
  });

  it("只保留插件库入口和卡片直接操作", async () => {
    render(<WorkbenchPage platform={bridge()} />);
    const toolbar = screen.getByRole("banner");
    await waitFor(() =>
      expect(within(toolbar).getByRole("button", { name: "打开插件库" })).toBeEnabled(),
    );

    expect(screen.queryByRole("button", { name: /布局编辑/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "打开设置" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "打开快速入口" })).not.toBeInTheDocument();

    await addJsonPlugin();
    expect(screen.queryByRole("button", { name: "打开 JSON 工具 菜单" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "锁定 JSON 工具" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "从工作台移除 JSON 工具" })).toBeInTheDocument();
  });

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

  it("点击设置关闭菜单并切换插件设置视图", async () => {
    githubTrendingPropsMock.mockClear();
    render(<WorkbenchPage platform={bridge()} />);
    await addPluginByName("GitHub趋势");

    await userEvent.click(screen.getByRole("button", { name: "打开 GitHub趋势 菜单" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "设置" }));

    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(getLatestGithubTrendingProps()).toMatchObject({ settingsOpen: true });

    act(() => {
      const props = getLatestGithubTrendingProps() as {
        onSettingsClose: () => void;
      };
      props.onSettingsClose();
    });
    expect(getLatestGithubTrendingProps()).toMatchObject({ settingsOpen: false });
  });

  it("GitHub趋势 菜单支持 Escape 和焦点移出关闭", async () => {
    render(<WorkbenchPage platform={bridge()} />);
    await addPluginByName("GitHub趋势");

    const trigger = screen.getByRole("button", { name: "打开 GitHub趋势 菜单" });
    await userEvent.click(trigger);
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    await userEvent.click(trigger);
    const menuItem = screen.getByRole("menuitem", { name: "设置" });
    menuItem.focus();
    await userEvent.tab();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("移除 GitHub趋势 时同时关闭菜单和设置状态", async () => {
    render(<WorkbenchPage platform={bridge()} />);
    await addPluginByName("GitHub趋势");

    await userEvent.click(screen.getByRole("button", { name: "打开 GitHub趋势 菜单" }));
    await userEvent.click(screen.getByRole("button", { name: "从工作台移除 GitHub趋势" }));

    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(screen.queryByText("GitHub趋势测试组件")).not.toBeInTheDocument();
  });

  it("GitHub趋势 配置只更新目标实例并在移除恢复后保留", async () => {
    githubTrendingPropsMock.mockClear();
    const saveAppState = vi.fn(async () => undefined);
    render(<WorkbenchPage platform={bridge({ saveAppState })} />);
    await addPluginByName("JSON 工具");
    await addPluginByName("GitHub趋势");
    const before = getLatestSavedState(saveAppState);
    const jsonBefore = before.pluginInstances.find((item) => item.pluginId === "json-tools");
    const githubBefore = before.pluginInstances.find((item) => item.pluginId === "github-trending");
    const nextConfig = {
      apiKey: "test-deepseek-key",
      cache: { dateKey: "2026-07-15", weekly: [], monthly: [] },
    };

    act(() => {
      const props = getLatestGithubTrendingProps() as {
        onConfigChange: (config: Record<string, unknown>) => void;
      };
      props.onConfigChange(nextConfig);
    });
    await waitFor(() => expect(saveAppState).toHaveBeenCalledTimes(3));

    const configured = getLatestSavedState(saveAppState);
    expect(configured.pluginInstances.find((item) => item.pluginId === "json-tools"))
      .toEqual(jsonBefore);
    expect(configured.pluginInstances.find((item) => item.pluginId === "github-trending"))
      .toMatchObject({ config: nextConfig, lastLayout: githubBefore?.lastLayout });

    await userEvent.click(screen.getByRole("button", { name: "从工作台移除 GitHub趋势" }));
    await userEvent.click(within(screen.getByRole("banner")).getByRole("button", {
      name: "打开插件库",
    }));
    await userEvent.click(screen.getByRole("button", { name: "添加 GitHub趋势" }));

    await waitFor(() => expect(saveAppState).toHaveBeenCalledTimes(5));

    expect(getLatestGithubTrendingProps()).toMatchObject({ config: nextConfig });
    const restored = getLatestSavedState(saveAppState).pluginInstances
      .find((item) => item.pluginId === "github-trending");
    expect(restored?.lastLayout).toEqual(githubBefore?.lastLayout);
  });

  it("GitHub趋势 完整明文 Key 不会被紧邻的布局保存覆盖回旧值", async () => {
    githubTrendingPropsMock.mockClear();
    const initialState = addOrRestorePlugin(
      createEmptyAppState("2026-07-15T00:00:00.000Z"),
      "github-trending",
      "2026-07-15T00:00:00.000Z",
    );
    initialState.pluginInstances[0].config = { apiKey: "x", cache: null };
    const saveAppState = vi.fn(async () => undefined);

    render(<WorkbenchPage platform={bridge({
      loadAppState: vi.fn(async () => initialState),
      saveAppState,
    })} />);

    await waitFor(() => expect(getLatestGithubTrendingProps()).toBeDefined());
    const nextApiKey = "sk-test-complete-plaintext-key";
    act(() => {
      const props = getLatestGithubTrendingProps() as {
        onConfigChange: (config: Record<string, unknown>) => void;
      };
      props.onConfigChange({ apiKey: nextApiKey, cache: null });
      const onDragStop = gridLayoutProps.current?.onDragStop as
        | ((layout: Array<Record<string, unknown>>) => void)
        | undefined;
      onDragStop?.(gridLayoutProps.current?.layout as Array<Record<string, unknown>>);
    });

    await waitFor(() => expect(saveAppState).toHaveBeenCalledTimes(2));
    const githubConfig = getLatestSavedState(saveAppState).pluginInstances
      .find((item) => item.pluginId === "github-trending")?.config;
    expect(githubConfig).toEqual({ apiKey: nextApiKey, cache: null });
  });

  it("GitHub趋势 Key 不会被同一事件周期的健康提醒保存覆盖", async () => {
    githubTrendingPropsMock.mockClear();
    let initialState = addOrRestorePlugin(
      createEmptyAppState("2026-07-15T00:00:00.000Z"),
      "health-reminder",
      "2026-07-15T00:00:00.000Z",
    );
    initialState = addOrRestorePlugin(
      initialState,
      "github-trending",
      "2026-07-15T00:00:00.000Z",
    );
    const githubInstance = initialState.pluginInstances
      .find((item) => item.pluginId === "github-trending");
    if (!githubInstance) {
      throw new Error("GitHub趋势实例不存在");
    }
    githubInstance.config = { apiKey: "x", cache: null };
    const saveAppState = vi.fn(async () => undefined);

    render(<WorkbenchPage platform={bridge({
      loadAppState: vi.fn(async () => initialState),
      saveAppState,
    })} />);

    await userEvent.click(await screen.findByRole("button", { name: "新增提醒" }));
    await userEvent.type(screen.getByLabelText("提醒标题"), "喝水");
    await userEvent.type(screen.getByLabelText("提醒文案"), "现在喝水");
    await userEvent.clear(screen.getByLabelText("间隔分钟数"));
    await userEvent.type(screen.getByLabelText("间隔分钟数"), "30");
    const nextConfig = { apiKey: "sk-test-complete-plaintext-key", cache: null };

    act(() => {
      const props = getLatestGithubTrendingProps() as {
        onConfigChange: (config: Record<string, unknown>) => void;
      };
      props.onConfigChange(nextConfig);
      fireEvent.click(screen.getByRole("button", { name: "保存提醒" }));
    });

    await waitFor(() => expect(saveAppState).toHaveBeenCalledTimes(2));
    const githubConfig = getLatestSavedState(saveAppState).pluginInstances
      .find((item) => item.pluginId === "github-trending")?.config;
    expect(githubConfig).toEqual(nextConfig);
  });

  it("GitHub趋势 使用局部低 chrome 样式", () => {
    expect(appCss).toMatch(/\.plugin-card--github-trending\s*{/);
    expect(appCss).toMatch(/\.plugin-card__body--github-trending\s*{[^}]*overflow:\s*hidden;[^}]*padding:\s*0;/s);
    expect(appCss).toMatch(/\.github-trending__item\s*{[^}]*border-bottom:/s);
    expect(appCss).toMatch(/\.plugin-card__menu\s*{[^}]*z-index:/s);
  });

  it("插件抽屉打开后 Tab 不会逃出 dialog", async () => {
    render(<WorkbenchPage platform={bridge()} />);

    await userEvent.click(await screen.findByRole("button", { name: "打开插件库" }));

    const dialog = screen.getByRole("dialog", { name: "插件库" });
    const closeButton = screen.getByRole("button", { name: "关闭插件库" });

    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(closeButton).toHaveFocus();

    await userEvent.tab({ shift: true });
    expect(dialog.contains(document.activeElement)).toBe(true);

    await userEvent.tab();
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it("从顶部工具栏打开插件库后，关闭会回到顶部触发按钮", async () => {
    render(<WorkbenchPage platform={bridge()} />);

    const toolbarButton = within(screen.getByRole("banner")).getByRole("button", { name: "打开插件库" });
    await userEvent.click(toolbarButton);
    await userEvent.click(screen.getByRole("button", { name: "关闭插件库" }));

    await waitFor(() => expect(toolbarButton).toHaveFocus());
  });

  it("modal 关闭后会在 inert 移除后再回焦", async () => {
    const originalRequestAnimationFrame = window.requestAnimationFrame;
    const originalCancelAnimationFrame = window.cancelAnimationFrame;
    let queuedFrame: FrameRequestCallback | null = null;

    window.requestAnimationFrame = vi.fn((callback: FrameRequestCallback) => {
      queuedFrame = callback;
      return 1;
    });
    window.cancelAnimationFrame = vi.fn();

    try {
      render(<WorkbenchPage platform={bridge()} />);

      const toolbarButton = within(screen.getByRole("banner")).getByRole("button", { name: "打开插件库" });
      const content = screen.getByRole("banner").parentElement as HTMLDivElement;

      await userEvent.click(toolbarButton);
      expect(content).toHaveAttribute("inert");

      await userEvent.click(screen.getByRole("button", { name: "关闭插件库" }));

      await waitFor(() => expect(content).not.toHaveAttribute("inert"));
      expect(toolbarButton).not.toHaveFocus();
      expect(window.requestAnimationFrame).toHaveBeenCalled();

      act(() => {
        queuedFrame?.(0);
      });

      expect(toolbarButton).toHaveFocus();
    } finally {
      window.requestAnimationFrame = originalRequestAnimationFrame;
      window.cancelAnimationFrame = originalCancelAnimationFrame;
    }
  });

  it("抽屉打开时按 ⌘, 不会打开设置", async () => {
    render(<WorkbenchPage platform={bridge()} />);

    await userEvent.click(await screen.findByRole("button", { name: "打开插件库" }));
    expect(screen.getByRole("dialog", { name: "插件库" })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: ",", metaKey: true });

    expect(screen.queryByRole("dialog", { name: "设置" })).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "插件库" })).toBeInTheDocument();
  });

  it("modal 打开时按 ⌘1 不会把焦点拉回工作台", async () => {
    render(<WorkbenchPage platform={bridge()} />);

    const toolbarButton = within(screen.getByRole("banner")).getByRole("button", {
      name: "打开插件库",
    });
    await userEvent.click(toolbarButton);

    const closeButton = screen.getByRole("button", { name: "关闭插件库" });
    closeButton.focus();
    expect(closeButton).toHaveFocus();

    fireEvent.keyDown(window, { key: "1", code: "Digit1", metaKey: true });

    expect(closeButton).toHaveFocus();
    expect(screen.getByRole("dialog", { name: "插件库" })).toBeInTheDocument();
  });

  it("工具栏 sticky 边界贴合滚动视口顶部", () => {
    render(<WorkbenchPage platform={bridge()} />);

    const toolbar = screen.getByRole("banner");

    expect(toolbar.style.position).toBe("sticky");
    expect(toolbar.style.top).toBe("0px");
    expect(toolbar.style.zIndex).toBe("8");
  });

  it("顶部视觉间距由工具栏自身的不透明背景承担", () => {
    expect(appCss).toMatch(/\.app-shell\s*{[^}]*padding:\s*0 24px 24px;/s);
    expect(appCss).toMatch(/\.toolbar\s*{[^}]*top:\s*0;[^}]*padding-top:\s*24px;/s);
    expect(appCss).toMatch(
      /@media \(max-width:\s*960px\)[\s\S]*?\.app-shell\s*{[^}]*padding:\s*0 16px 16px;[^}]*}[\s\S]*?\.toolbar\s*{[^}]*padding-top:\s*16px;/,
    );
  });

  it("空工作台 CTA 打开抽屉后，首个插件添加导致 CTA 卸载时会回退到顶部插件库按钮", async () => {
    render(<WorkbenchPage platform={bridge()} />);

    const toolbarButton = within(screen.getByRole("banner")).getByRole("button", { name: "打开插件库" });
    await userEvent.click(screen.getByRole("button", { name: "打开插件库" }));
    await userEvent.click(screen.getByRole("button", { name: "添加 JSON 工具" }));
    await userEvent.click(screen.getByRole("button", { name: "关闭插件库" }));

    await waitFor(() => expect(toolbarButton).toHaveFocus());
  });

  it("直接移除插件且不确认，并支持从抽屉恢复和持久化", async () => {
    const saveAppState = vi.fn(async () => undefined);
    const platform = bridge({ saveAppState });

    render(<WorkbenchPage platform={platform} />);

    await addJsonPlugin();

    expect(saveAppState).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "插件配置" })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "从工作台移除 JSON 工具" }));

    expect(saveAppState).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("确认删除")).not.toBeInTheDocument();
    expect(screen.queryByText("已移除插件")).not.toBeInTheDocument();

    await userEvent.click(within(screen.getByRole("banner")).getByRole("button", { name: "打开插件库" }));
    expect(screen.getByRole("button", { name: "添加 JSON 工具" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "添加 JSON 工具" }));

    expect(saveAppState).toHaveBeenCalledTimes(3);
    expect(screen.getByLabelText("工作台")).toHaveTextContent("JSON 工具");
  });

  it("状态保存会串行化，后一次写入会等待前一次完成后再开始", async () => {
    const firstSave = deferred<void>();
    const saveOrder: string[] = [];
    const saveAppState = vi.fn(async (state: ReturnType<typeof createEmptyAppState>) => {
      saveOrder.push(state.pluginInstances.filter((item) => item.visibleOnWorkbench).map((item) => item.pluginId).join(",") || "empty");
      if (saveOrder.length === 1) {
        await firstSave.promise;
      }
    });
    const platform = bridge({ saveAppState });

    render(<WorkbenchPage platform={platform} />);

    await addJsonPlugin();
    await userEvent.click(screen.getByRole("button", { name: "从工作台移除 JSON 工具" }));

    expect(saveAppState).toHaveBeenCalledTimes(1);
    expect(saveOrder).toEqual(["json-tools"]);

    firstSave.resolve();

    await waitFor(() => expect(saveAppState).toHaveBeenCalledTimes(2));
    expect(saveOrder).toEqual(["json-tools", "empty"]);
  });

  it("卡片聚焦后按 Enter 会把焦点送入卡片主要操作", async () => {
    render(<WorkbenchPage platform={bridge()} />);

    await userEvent.click(await screen.findByRole("button", { name: "打开插件库" }));
    await userEvent.click(screen.getByRole("button", { name: "添加 JSON 工具" }));
    await userEvent.click(screen.getByRole("button", { name: "关闭插件库" }));

    const card = screen.getByLabelText("JSON 工具卡片");

    card.focus();
    expect(card).toHaveFocus();

    await userEvent.keyboard("{Enter}");

    expect(screen.getByRole("button", { name: "格式化" })).toHaveFocus();
  });

  it("JSON 插件生成输出后自动通过平台写入剪贴板", async () => {
    const writeClipboard = vi.fn(async () => undefined);
    render(<WorkbenchPage platform={bridge({ writeClipboard })} />);

    await userEvent.click(await screen.findByRole("button", { name: "打开插件库" }));
    await userEvent.click(screen.getByRole("button", { name: "添加 JSON 工具" }));
    await userEvent.click(screen.getByRole("button", { name: "关闭插件库" }));

    expect(screen.queryByRole("button", { name: "复制输出" })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("JSON 输入"), { target: { value: '{"name":"pwc"}' } });
    await userEvent.click(screen.getByRole("button", { name: "格式化" }));

    await waitFor(() =>
      expect(writeClipboard).toHaveBeenCalledWith('{\n  "name": "pwc"\n}'),
    );
    expect(screen.getByRole("status")).toHaveTextContent("已格式化并复制");
  });

  it("JSON 插件解析失败时保留上一份合法输出", async () => {
    render(<WorkbenchPage platform={bridge()} />);

    await userEvent.click(await screen.findByRole("button", { name: "打开插件库" }));
    await userEvent.click(screen.getByRole("button", { name: "添加 JSON 工具" }));
    await userEvent.click(screen.getByRole("button", { name: "关闭插件库" }));

    const input = screen.getByLabelText("JSON 输入");
    const output = screen.getByLabelText("JSON 输出");

    fireEvent.change(input, { target: { value: '{"name":"pwc"}' } });
    await userEvent.click(screen.getByRole("button", { name: "格式化" }));
    expect(output).toHaveValue('{\n  "name": "pwc"\n}');

    await userEvent.clear(input);
    fireEvent.change(input, { target: { value: "{bad" } });
    await userEvent.click(screen.getByRole("button", { name: "压缩" }));

    expect(screen.getByText(/JSON 解析失败/)).toBeInTheDocument();
    expect(output).toHaveValue('{\n  "name": "pwc"\n}');
  });

  it("JSON 操作成功后通过 Workbench 持久化诊断计数，失败时不递增", async () => {
    const saveAppState = vi.fn(async () => undefined);
    render(<WorkbenchPage platform={bridge({ saveAppState })} />);

    await userEvent.click(await screen.findByRole("button", { name: "打开插件库" }));
    await userEvent.click(screen.getByRole("button", { name: "添加 JSON 工具" }));
    await userEvent.click(screen.getByRole("button", { name: "关闭插件库" }));

    const input = screen.getByLabelText("JSON 输入");

    fireEvent.change(input, { target: { value: '{"name":"pwc"}' } });
    await userEvent.click(screen.getByRole("button", { name: "格式化" }));
    expect(getLatestSavedState(saveAppState).diagnostics).toMatchObject({
      jsonFormatOperations: 1,
      jsonCompressOperations: 0,
    });

    fireEvent.change(input, { target: { value: "{bad" } });
    await userEvent.click(screen.getByRole("button", { name: "压缩" }));
    expect(getLatestSavedState(saveAppState).diagnostics).toMatchObject({
      jsonFormatOperations: 1,
      jsonCompressOperations: 0,
    });

    fireEvent.change(input, { target: { value: '{"name":"pwc"}' } });
    await userEvent.click(screen.getByRole("button", { name: "压缩" }));
    expect(getLatestSavedState(saveAppState).diagnostics).toMatchObject({
      jsonFormatOperations: 1,
      jsonCompressOperations: 1,
    });
  });

  it("二维码生成和解码成功后通过 Workbench 持久化诊断计数", async () => {
    createQrDataUrlMock.mockResolvedValue({ ok: true, dataUrl: "data:image/png;base64,mock-generated" });
    decodeQrFromImageDataMock.mockReturnValue({ ok: true, text: "hello" });
    vi.stubGlobal("FileReader", MockFileReader as unknown as typeof FileReader);
    vi.stubGlobal("Image", MockImage as unknown as typeof Image);
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      qrCanvasContext as unknown as CanvasRenderingContext2D,
    );
    qrCanvasContext.drawImage.mockClear();
    qrCanvasContext.getImageData.mockClear();

    try {
      const saveAppState = vi.fn(async () => undefined);
      render(<WorkbenchPage platform={bridge({ saveAppState })} />);

      await userEvent.click(await screen.findByRole("button", { name: "打开插件库" }));
      await userEvent.click(screen.getByRole("button", { name: "添加 二维码生成器" }));
      await userEvent.click(screen.getByRole("button", { name: "关闭插件库" }));

      fireEvent.change(screen.getByLabelText("二维码内容"), {
        target: { value: "https://example.com" },
      });

      expect(await screen.findByAltText("二维码预览")).toBeInTheDocument();
      await waitFor(() =>
        expect(getLatestSavedState(saveAppState).diagnostics.qrGenerateOperations).toBe(1),
      );

      await userEvent.click(screen.getByRole("button", { name: "解码" }));

      const uploadPane = document.querySelector(".qr-plugin__upload-pane");
      if (!(uploadPane instanceof HTMLElement)) {
        throw new Error("缺少二维码上传 pane");
      }

      const fileInput = within(uploadPane).getByLabelText("选择二维码图片");
      if (!(fileInput instanceof HTMLInputElement)) {
        throw new Error("缺少二维码文件输入");
      }

      const file = new File(["png"], "hello.png", { type: "image/png" });
      fireEvent.change(fileInput, { target: { files: [file] } });

      expect(await screen.findByDisplayValue("hello")).toBeInTheDocument();
      expect(getLatestSavedState(saveAppState).diagnostics).toMatchObject({
        qrGenerateOperations: 1,
        qrDecodeOperations: 1,
      });
    } finally {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    }
  });

  it("⌘1 会把焦点送回工作台中的第一个卡片", async () => {
    render(<WorkbenchPage platform={bridge()} />);

    await addJsonPlugin();

    const drawerButton = within(screen.getByRole("banner")).getByRole("button", {
      name: "打开插件库",
    });
    drawerButton.focus();
    expect(drawerButton).toHaveFocus();

    fireEvent.keyDown(window, { key: "1", code: "Digit1", metaKey: true });

    const workbench = screen.getByLabelText("工作台");
    const card = screen.getByLabelText("JSON 工具卡片");
    expect(document.activeElement === workbench || document.activeElement === card).toBe(true);
  });

  it("网格使用带 ref 的标准 resize handle", async () => {
    render(<WorkbenchPage platform={bridge()} />);

    await addJsonPlugin();

    expect(typeof gridLayoutProps.current?.resizeHandle).toBe("function");

    const handleRef = createRef<HTMLDivElement>();
    const resizeHandle = (
      gridLayoutProps.current?.resizeHandle as
        | ((axis: string, ref: Ref<HTMLElement>) => ReactNode)
        | undefined
    )?.("se", handleRef);

    const { container } = render(<>{resizeHandle}</>);
    const handleElement = container.firstElementChild;

    expect(handleElement).not.toBeNull();
    expect(handleRef.current).toBe(handleElement);
    expect(handleElement).toHaveClass("react-resizable-handle");
    expect(handleElement).toHaveClass("react-resizable-handle-se");
    expect(handleElement).toHaveClass("resize-handle");
  });

  it("网格宽度来自工作台容器测量值，而不是 window 宽度估算", async () => {
    const originalResizeObserver = globalThis.ResizeObserver;
    const originalInnerWidth = window.innerWidth;

    class ResizeObserverMock {
      constructor(callback: ResizeObserverCallback) {
        resizeObserverState.callback = callback;
      }

      disconnect = resizeObserverState.disconnect;
      observe = resizeObserverState.observe;
      unobserve() {}
    }

    globalThis.ResizeObserver = ResizeObserverMock as unknown as typeof ResizeObserver;
    window.innerWidth = 1440;

    try {
      render(<WorkbenchPage platform={bridge()} />);

      const workbench = screen.getByLabelText("工作台");
      Object.defineProperty(workbench, "clientWidth", {
        configurable: true,
        value: 720,
      });

      await userEvent.click(await screen.findByRole("button", { name: "打开插件库" }));
      await userEvent.click(screen.getByRole("button", { name: "添加 JSON 工具" }));
      await userEvent.click(screen.getByRole("button", { name: "关闭插件库" }));

      expect(resizeObserverState.observe).toHaveBeenCalled();

      resizeObserverState.callback?.(
        [{ contentRect: { width: 720 } } as ResizeObserverEntry],
        {} as ResizeObserver,
      );

      await waitFor(() => expect(gridLayoutProps.current?.width).toBe(720));
    } finally {
      globalThis.ResizeObserver = originalResizeObserver;
      window.innerWidth = originalInnerWidth;
    }
  });

  it("没有 ResizeObserver 时会回退读取工作台容器 clientWidth", async () => {
    const originalResizeObserver = globalThis.ResizeObserver;

    globalThis.ResizeObserver = undefined as unknown as typeof ResizeObserver;

    try {
      render(<WorkbenchPage platform={bridge()} />);

      const workbench = screen.getByLabelText("工作台");
      Object.defineProperty(workbench, "clientWidth", {
        configurable: true,
        value: 640,
      });

      await userEvent.click(await screen.findByRole("button", { name: "打开插件库" }));
      await userEvent.click(screen.getByRole("button", { name: "添加 JSON 工具" }));
      await userEvent.click(screen.getByRole("button", { name: "关闭插件库" }));

      fireEvent(window, new Event("resize"));

      await waitFor(() => expect(gridLayoutProps.current?.width).toBe(640));
    } finally {
      globalThis.ResizeObserver = originalResizeObserver;
    }
  });
});
