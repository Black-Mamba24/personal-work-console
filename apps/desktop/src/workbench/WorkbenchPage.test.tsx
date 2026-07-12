import { createRef, type ComponentProps, type ReactNode, type Ref } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { createEmptyAppState } from "@pwc/storage";
import { addOrRestorePlugin } from "@pwc/workbench-core";
import { createQrDataUrl, decodeQrFromImageData } from "../plugins/qr/qrTools";
import { WorkbenchPage } from "./WorkbenchPage";
import type { PlatformBridge } from "../app/platform";

const gridLayoutProps = vi.hoisted(() => ({
  current: null as Record<string, unknown> | null,
}));

const resizeObserverState = vi.hoisted(() => ({
  callback: null as ResizeObserverCallback | null,
  disconnect: vi.fn(),
  observe: vi.fn(),
}));

const aiNewsRenderMock = vi.hoisted(() => vi.fn());
const aiNewsUnmountMock = vi.hoisted(() => vi.fn());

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
    gridLayoutProps.current = props;
    return <div data-testid="grid-layout">{children}</div>;
  },
}));

const createQrDataUrlMock = vi.mocked(createQrDataUrl);
const decodeQrFromImageDataMock = vi.mocked(decodeQrFromImageData);

function bridge(overrides: Partial<PlatformBridge> = {}): PlatformBridge {
  return {
    loadAppState: vi.fn(async () => createEmptyAppState("2026-07-09T00:00:00.000Z")),
    saveAppState: vi.fn(async () => undefined),
    getDataFilePath: vi.fn(async () => "/tmp/personal-work-console/app-state.json"),
    getNotificationPermissionStatus: vi.fn(async () => "granted" as const),
    requestNotificationPermission: vi.fn(async () => "granted" as const),
    sendDesktopNotification: vi.fn(async () => undefined),
    writeClipboard: vi.fn(async () => undefined),
    ...overrides,
  };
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

  it("启动时只重排退出期间错过的提醒而不补发", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-10T11:00:00.000Z"));

    try {
      const initialState = stateWithIntervalReminder({
        nextTriggerAt: "2026-07-10T10:30:00.000Z",
      });
      const sendDesktopNotification = vi.fn(async () => undefined);
      const saveAppState = vi.fn(async () => undefined);

      render(
        <WorkbenchPage
          platform={bridge({
            loadAppState: vi.fn(async () => initialState),
            saveAppState,
            sendDesktopNotification,
          })}
        />,
      );

      await act(async () => Promise.resolve());
      await act(async () => vi.advanceTimersByTimeAsync(30_000));

      expect(sendDesktopNotification).not.toHaveBeenCalled();
      expect(getLatestSavedState(saveAppState).healthReminderRules[0]).toMatchObject({
        lastTriggeredAt: null,
        nextTriggerAt: "2026-07-10T11:45:00.000Z",
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("轮询间隔异常拉长时跳过错过提醒", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-10T10:00:00.000Z"));

    try {
      const initialState = stateWithIntervalReminder({
        nextTriggerAt: "2026-07-10T10:45:00.000Z",
      });
      const sendDesktopNotification = vi.fn(async () => undefined);
      const saveAppState = vi.fn(async () => undefined);

      render(<WorkbenchPage platform={bridge({
        loadAppState: vi.fn(async () => initialState),
        saveAppState,
        sendDesktopNotification,
      })} />);

      await act(async () => Promise.resolve());
      vi.setSystemTime(new Date("2026-07-10T12:00:00.000Z"));
      await act(async () => vi.advanceTimersByTimeAsync(30_000));

      expect(sendDesktopNotification).not.toHaveBeenCalled();
      expect(getLatestSavedState(saveAppState).healthReminderRules[0].nextTriggerAt)
        .toBe("2026-07-10T12:45:30.000Z");
    } finally {
      vi.useRealTimers();
    }
  });

  it("通知发送失败时记录权限失败次数且不增加成功次数，并保持当前规则重排语义", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-10T10:00:00.000Z"));

    try {
      const initialState = stateWithIntervalReminder({
        nextTriggerAt: "2026-07-10T10:00:30.000Z",
      });

      const sendDesktopNotification = vi.fn(async () => {
        throw new Error("not granted");
      });
      const saveAppState = vi.fn(async () => undefined);
      const platform = bridge({
        loadAppState: vi.fn(async () => initialState),
        saveAppState,
        sendDesktopNotification,
      });

      render(<WorkbenchPage platform={platform} />);
      await act(async () => {
        await Promise.resolve();
      });

      await act(async () => {
        await vi.advanceTimersByTimeAsync(30_000);
      });

      expect(sendDesktopNotification).toHaveBeenCalledTimes(1);

      const state = getLatestSavedState(saveAppState);
      expect(state.diagnostics.healthNotificationsSent).toBe(0);
      expect(state.diagnostics.notificationPermissionFailures).toBe(1);
      expect(state.healthReminderRules[0]).toMatchObject({
        lastTriggeredAt: "2026-07-10T10:00:30.000Z",
        nextTriggerAt: "2026-07-10T10:45:30.000Z",
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("健康提醒到期后只通知一次，并基于当前时间重算下一次触发", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-10T10:00:00.000Z"));

    try {
      const initialState = stateWithIntervalReminder({
        nextTriggerAt: "2026-07-10T10:00:30.000Z",
      });

      const sendDesktopNotification = vi.fn(async () => undefined);
      const saveAppState = vi.fn(async () => undefined);
      const platform = bridge({
        loadAppState: vi.fn(async () => initialState),
        saveAppState,
        sendDesktopNotification,
      });

      render(<WorkbenchPage platform={platform} />);
      await act(async () => {
        await Promise.resolve();
      });
      expect(screen.getByRole("button", { name: "新增提醒" })).toBeInTheDocument();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(30_000);
      });

      expect(sendDesktopNotification).toHaveBeenCalledTimes(1);
      expect(sendDesktopNotification).toHaveBeenCalledWith({ title: "站起来", body: "喝水走动" });

      const latestSavedState = getLatestSavedState(saveAppState);
      expect(latestSavedState.healthReminderRules[0]).toMatchObject({
        lastTriggeredAt: "2026-07-10T10:00:30.000Z",
        nextTriggerAt: "2026-07-10T10:45:30.000Z",
      });
      expect(latestSavedState.diagnostics.healthNotificationsSent).toBe(1);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(30_000);
      });

      expect(sendDesktopNotification).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("通知发送期间的用户修改不会被旧提醒快照覆盖", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-10T10:00:00.000Z"));

    try {
      const initialState = stateWithIntervalReminder({
        nextTriggerAt: "2026-07-10T10:00:30.000Z",
      });
      initialState.diagnostics.healthNotificationsSent = 4;

      const pendingNotification = deferred<void>();
      const sendDesktopNotification = vi.fn(() => pendingNotification.promise);
      const saveAppState = vi.fn(async () => undefined);

      render(
        <WorkbenchPage
          platform={bridge({
            loadAppState: vi.fn(async () => initialState),
            saveAppState,
            sendDesktopNotification,
          })}
        />,
      );

      await act(async () => Promise.resolve());
      await act(async () => vi.advanceTimersByTimeAsync(30_000));
      expect(sendDesktopNotification).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByRole("button", { name: "打开插件库" }));
      fireEvent.click(screen.getByRole("button", { name: "添加 JSON 工具" }));
      fireEvent.click(screen.getByRole("button", { name: "关闭插件库" }));
      fireEvent.change(screen.getByLabelText("JSON 输入"), { target: { value: '{"name":"pwc"}' } });
      fireEvent.click(screen.getByRole("button", { name: "格式化" }));

      pendingNotification.resolve(undefined);
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      const latestSavedState = getLatestSavedState(saveAppState);
      expect(latestSavedState.pluginInstances.map((item) => item.pluginId)).toEqual([
        "health-reminder",
        "json-tools",
      ]);
      expect(latestSavedState.layout.map((item) => item.instanceId)).toContain("json-tools-main");
      expect(latestSavedState.healthReminderRules[0]).toMatchObject({
        lastTriggeredAt: "2026-07-10T10:00:30.000Z",
        nextTriggerAt: "2026-07-10T10:45:30.000Z",
      });
      expect(latestSavedState.diagnostics).toMatchObject({
        pluginInstancesAdded: 2,
        healthNotificationsSent: 5,
        notificationPermissionFailures: 0,
        jsonFormatOperations: 1,
      });
    } finally {
      vi.useRealTimers();
    }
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
      screen.getByText("请在系统设置 > 通知中允许 Personal Work Console 发送通知。"),
    ).toBeInTheDocument();
  });

  it("加载完成前不能使用受保护入口，完成后才可以继续操作", async () => {
    const pendingState = deferred<ReturnType<typeof createEmptyAppState> | null>();
    const platform = bridge({
      loadAppState: vi.fn(async () => pendingState.promise),
    });

    render(<WorkbenchPage platform={platform} />);

    const openDrawerButton = screen.getByRole("button", { name: "打开插件库" });
    const editLayoutButton = screen.getByRole("button", { name: "进入布局编辑" });
    const openSettingsButton = screen.getByRole("button", { name: "打开设置" });
    const quickEntryButton = screen.getByRole("button", { name: "打开快速入口" });

    expect(openDrawerButton).toBeDisabled();
    expect(editLayoutButton).toBeDisabled();
    expect(openSettingsButton).toBeDisabled();
    expect(quickEntryButton).toBeDisabled();
    expect(quickEntryButton).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("dialog", { name: "插件库" })).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "设置" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "退出布局编辑" })).not.toBeInTheDocument();

    await userEvent.click(openDrawerButton);
    await userEvent.click(editLayoutButton);
    await userEvent.click(openSettingsButton);
    await userEvent.click(quickEntryButton);

    expect(screen.queryByRole("dialog", { name: "插件库" })).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "设置" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "退出布局编辑" })).not.toBeInTheDocument();
    expect(quickEntryButton).toHaveAttribute("aria-expanded", "false");

    pendingState.resolve(createEmptyAppState("2026-07-09T00:00:00.000Z"));

    await waitFor(() => expect(openDrawerButton).toBeEnabled());
    await waitFor(() => expect(editLayoutButton).toBeEnabled());
    await waitFor(() => expect(openSettingsButton).toBeEnabled());
    await waitFor(() => expect(quickEntryButton).toBeEnabled());

    await userEvent.click(openDrawerButton);
    await userEvent.click(screen.getByRole("button", { name: "添加 JSON 工具" }));
    await userEvent.click(openSettingsButton);

    expect(screen.getByLabelText("工作台")).toHaveTextContent("JSON 工具");
    expect(screen.getByRole("dialog", { name: "设置" })).toBeInTheDocument();
  });

  it("插件库默认收起，打开后可以添加 JSON 工具", async () => {
    render(<WorkbenchPage platform={bridge()} />);

    expect(screen.queryByRole("dialog", { name: "插件库" })).not.toBeInTheDocument();
    await userEvent.click(await screen.findByRole("button", { name: "打开插件库" }));
    await userEvent.click(screen.getByRole("button", { name: "添加 JSON 工具" }));

    expect(screen.getByLabelText("工作台")).toHaveTextContent("JSON 工具");
  });

  it("空工作台引导文案包含 AI资讯", async () => {
    render(<WorkbenchPage platform={bridge()} />);

    expect(await screen.findByText("从插件库添加健康提醒、JSON 工具、二维码生成器或 AI资讯。"))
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

  it("移除 AI资讯 后卸载插件组件并回到可恢复状态", async () => {
    aiNewsRenderMock.mockClear();
    aiNewsUnmountMock.mockClear();

    render(<WorkbenchPage platform={bridge()} />);

    await userEvent.click(await screen.findByRole("button", { name: "打开插件库" }));
    await userEvent.click(screen.getByRole("button", { name: "添加 AI资讯" }));
    await userEvent.click(screen.getByRole("button", { name: "关闭插件库" }));

    expect(screen.getByText("AI资讯测试组件")).toBeInTheDocument();
    const renderCountAfterAdd = aiNewsRenderMock.mock.calls.length;

    await userEvent.click(screen.getByRole("button", { name: "打开 AI资讯 菜单" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "从工作台移除" }));

    await waitFor(() => expect(aiNewsUnmountMock).toHaveBeenCalledTimes(1));
    expect(screen.queryByText("AI资讯测试组件")).not.toBeInTheDocument();

    await userEvent.click(within(screen.getByRole("banner")).getByRole("button", { name: "打开插件库" }));

    await userEvent.click(screen.getByRole("button", { name: "恢复 AI资讯" }));

    expect(screen.getByText("AI资讯测试组件")).toBeInTheDocument();
    expect(aiNewsRenderMock.mock.calls.length).toBeGreaterThan(renderCountAfterAdd);
  });

  it("已添加插件不会重复添加第二个实例", async () => {
    render(<WorkbenchPage platform={bridge()} />);

    await userEvent.click(await screen.findByRole("button", { name: "打开插件库" }));
    await userEvent.click(screen.getByRole("button", { name: "添加 JSON 工具" }));

    expect(screen.getByRole("button", { name: "JSON 工具已添加" })).toBeDisabled();
  });

  it("设置入口展示本地数据路径、通知权限和系统动作入口", async () => {
    render(<WorkbenchPage platform={bridge()} />);

    await userEvent.click(await screen.findByRole("button", { name: "打开设置" }));

    const dialog = screen.getByRole("dialog", { name: "设置" });

    expect(dialog).toBeInTheDocument();
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(screen.getByText("/tmp/personal-work-console/app-state.json")).toBeInTheDocument();
    expect(screen.getByText("granted")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "在 Finder 中显示" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "打开系统通知设置" })).toBeDisabled();
    expect(screen.queryByText("后续接入系统动作")).not.toBeInTheDocument();
  });

  it("设置弹窗打开后 Tab 不会逃出 dialog", async () => {
    render(<WorkbenchPage platform={bridge()} />);

    await userEvent.click(await screen.findByRole("button", { name: "打开设置" }));

    const dialog = screen.getByRole("dialog", { name: "设置" });
    const closeButton = screen.getByRole("button", { name: "关闭设置" });

    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(closeButton).toHaveFocus();

    await userEvent.tab({ shift: true });
    expect(dialog.contains(document.activeElement)).toBe(true);

    await userEvent.tab();
    expect(dialog.contains(document.activeElement)).toBe(true);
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

  it("从悬浮快速入口打开插件库后，Escape 关闭会回到悬浮插件库按钮", async () => {
    render(<WorkbenchPage platform={bridge()} />);

    await userEvent.click(screen.getByRole("button", { name: "打开快速入口" }));
    const quickDrawerButton = document.querySelector<HTMLButtonElement>(".quick-entry__action--drawer");

    expect(quickDrawerButton).not.toBeNull();
    expect(quickDrawerButton).toHaveClass("quick-entry__action--drawer");

    await userEvent.click(quickDrawerButton!);
    await userEvent.keyboard("{Escape}");

    await waitFor(() => expect(quickDrawerButton).toHaveFocus());
  });

  it("从悬浮快速入口打开设置后，关闭会回到悬浮设置按钮", async () => {
    render(<WorkbenchPage platform={bridge()} />);

    await userEvent.click(screen.getByRole("button", { name: "打开快速入口" }));
    const quickSettingsButton = document.querySelector<HTMLButtonElement>(".quick-entry__action--settings");

    expect(quickSettingsButton).not.toBeNull();
    expect(quickSettingsButton).toHaveClass("quick-entry__action--settings");

    await userEvent.click(quickSettingsButton!);
    await userEvent.click(screen.getByRole("button", { name: "关闭设置" }));

    await waitFor(() => expect(quickSettingsButton).toHaveFocus());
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

  it("设置打开时按 ⌘⇧L 不会打开抽屉", async () => {
    render(<WorkbenchPage platform={bridge()} />);

    await userEvent.click(await screen.findByRole("button", { name: "打开设置" }));
    expect(screen.getByRole("dialog", { name: "设置" })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "L", metaKey: true, shiftKey: true });

    expect(screen.queryByRole("dialog", { name: "插件库" })).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "设置" })).toBeInTheDocument();
  });

  it("modal 打开时按 ⌘E 不会切换布局编辑", async () => {
    render(<WorkbenchPage platform={bridge()} />);

    await userEvent.click(await screen.findByRole("button", { name: "打开设置" }));
    fireEvent.keyDown(window, { key: "e", metaKey: true });

    expect(screen.queryByRole("button", { name: "退出布局编辑" })).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "设置" })).toBeInTheDocument();
  });

  it("modal 打开时按 ⌘1 不会把焦点拉回工作台", async () => {
    render(<WorkbenchPage platform={bridge()} />);

    await userEvent.click(await screen.findByRole("button", { name: "打开插件库" }));
    await userEvent.click(screen.getByRole("button", { name: "添加 JSON 工具" }));
    await userEvent.click(screen.getByRole("button", { name: "打开设置" }));

    const closeButton = screen.getByRole("button", { name: "关闭设置" });
    closeButton.focus();
    expect(closeButton).toHaveFocus();

    fireEvent.keyDown(window, { key: "1", code: "Digit1", metaKey: true });

    expect(closeButton).toHaveFocus();
    expect(screen.getByRole("dialog", { name: "设置" })).toBeInTheDocument();
  });

  it("卡片菜单打开后再打开设置，Escape 会优先关闭设置", async () => {
    render(<WorkbenchPage platform={bridge()} />);

    await userEvent.click(await screen.findByRole("button", { name: "打开插件库" }));
    await userEvent.click(screen.getByRole("button", { name: "添加 JSON 工具" }));
    await userEvent.click(screen.getByRole("button", { name: "关闭插件库" }));
    await userEvent.click(screen.getByRole("button", { name: "打开 JSON 工具 菜单" }));

    expect(screen.getByRole("menu", { name: "JSON 工具菜单" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "打开设置" }));

    expect(screen.getByRole("dialog", { name: "设置" })).toBeInTheDocument();
    expect(screen.queryByRole("menu", { name: "JSON 工具菜单" })).not.toBeInTheDocument();

    await userEvent.keyboard("{Escape}");

    expect(screen.queryByRole("dialog", { name: "设置" })).not.toBeInTheDocument();
  });

  it("卡片菜单打开后再打开插件库，Escape 会优先关闭插件库", async () => {
    render(<WorkbenchPage platform={bridge()} />);

    await userEvent.click(await screen.findByRole("button", { name: "打开插件库" }));
    await userEvent.click(screen.getByRole("button", { name: "添加 JSON 工具" }));
    await userEvent.click(screen.getByRole("button", { name: "关闭插件库" }));
    await userEvent.click(screen.getByRole("button", { name: "打开 JSON 工具 菜单" }));

    expect(screen.getByRole("menu", { name: "JSON 工具菜单" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "打开插件库" }));

    expect(screen.getByRole("dialog", { name: "插件库" })).toBeInTheDocument();
    expect(screen.queryByRole("menu", { name: "JSON 工具菜单" })).not.toBeInTheDocument();

    await userEvent.keyboard("{Escape}");

    expect(screen.queryByRole("dialog", { name: "插件库" })).not.toBeInTheDocument();
  });

  it("悬浮快速入口动作按钮带有罗盘方位 class", async () => {
    render(<WorkbenchPage platform={bridge()} />);

    await userEvent.click(screen.getByRole("button", { name: "打开快速入口" }));

    expect(document.querySelector(".quick-entry__action--settings")).not.toBeNull();
    expect(document.querySelector(".quick-entry__action--edit")).not.toBeNull();
    expect(document.querySelector(".quick-entry__action--drawer")).not.toBeNull();
  });

  it("快速入口采用设置上方、编辑左侧、插件库右侧的罗盘布局，工具栏为 sticky", async () => {
    render(<WorkbenchPage platform={bridge()} />);

    await userEvent.click(screen.getByRole("button", { name: "打开快速入口" }));
    const toolbar = screen.getByRole("banner");
    const toggle = screen.getByRole("button", { name: "打开快速入口" });
    const settings = document.querySelector<HTMLElement>(".quick-entry__action--settings");
    const edit = document.querySelector<HTMLElement>(".quick-entry__action--edit");
    const drawer = document.querySelector<HTMLElement>(".quick-entry__action--drawer");

    expect(toolbar.style.position).toBe("sticky");
    expect(toolbar.style.top).toBe("24px");
    expect(toolbar.style.zIndex).toBe("8");
    expect(toggle.style.left).toBe("112px");
    expect(toggle.style.bottom).toBe("0px");
    expect(settings?.style.left).toBe("112px");
    expect(settings?.style.bottom).toBe("56px");
    expect(edit?.style.left).toBe("64px");
    expect(edit?.style.bottom).toBe("0px");
    expect(drawer?.style.left).toBe("160px");
    expect(drawer?.style.bottom).toBe("0px");
  });

  it("先从悬浮入口打开后，再用 ⌘⇧L 打开抽屉，关闭后回到顶部插件库按钮", async () => {
    render(<WorkbenchPage platform={bridge()} />);

    await userEvent.click(screen.getByRole("button", { name: "打开快速入口" }));
    const quickDrawerButton = document.querySelector<HTMLButtonElement>(".quick-entry__action--drawer");
    await userEvent.click(quickDrawerButton!);
    await userEvent.click(screen.getByRole("button", { name: "关闭插件库" }));

    const toolbarButton = within(screen.getByRole("banner")).getByRole("button", { name: "打开插件库" });
    fireEvent.keyDown(window, { key: "L", metaKey: true, shiftKey: true });
    await userEvent.click(screen.getByRole("button", { name: "关闭插件库" }));

    await waitFor(() => expect(toolbarButton).toHaveFocus());
  });

  it("空工作台 CTA 打开抽屉后，首个插件添加导致 CTA 卸载时会回退到顶部插件库按钮", async () => {
    render(<WorkbenchPage platform={bridge()} />);

    const toolbarButton = within(screen.getByRole("banner")).getByRole("button", { name: "打开插件库" });
    await userEvent.click(screen.getByRole("button", { name: "打开插件库" }));
    await userEvent.click(screen.getByRole("button", { name: "添加 JSON 工具" }));
    await userEvent.click(screen.getByRole("button", { name: "关闭插件库" }));

    await waitFor(() => expect(toolbarButton).toHaveFocus());
  });

  it("普通模式通过卡片菜单移除插件，并支持从抽屉恢复且持久化", async () => {
    const saveAppState = vi.fn(async () => undefined);
    const platform = bridge({ saveAppState });

    render(<WorkbenchPage platform={platform} />);

    await userEvent.click(await screen.findByRole("button", { name: "打开插件库" }));
    await userEvent.click(screen.getByRole("button", { name: "添加 JSON 工具" }));

    expect(saveAppState).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "移除 JSON 工具" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "插件配置" })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "打开 JSON 工具 菜单" }));
    const menu = screen.getByRole("menu", { name: "JSON 工具菜单" });

    expect(within(menu).getByRole("menuitem", { name: "插件配置" })).toBeInTheDocument();
    await userEvent.click(within(menu).getByRole("menuitem", { name: "从工作台移除" }));

    expect(saveAppState).toHaveBeenCalledTimes(2);

    await userEvent.click(within(screen.getByRole("banner")).getByRole("button", { name: "打开插件库" }));
    expect(screen.getByRole("button", { name: "恢复 JSON 工具" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "恢复 JSON 工具" }));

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

    await userEvent.click(await screen.findByRole("button", { name: "打开插件库" }));
    await userEvent.click(screen.getByRole("button", { name: "添加 JSON 工具" }));
    await userEvent.click(screen.getByRole("button", { name: "关闭插件库" }));
    await userEvent.click(screen.getByRole("button", { name: "打开 JSON 工具 菜单" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "从工作台移除" }));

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

  it("卡片内部菜单按钮按 Enter 时保留自身行为，不会被卡片容器截走", async () => {
    render(<WorkbenchPage platform={bridge()} />);

    await userEvent.click(await screen.findByRole("button", { name: "打开插件库" }));
    await userEvent.click(screen.getByRole("button", { name: "添加 JSON 工具" }));
    await userEvent.click(screen.getByRole("button", { name: "关闭插件库" }));

    const menuButton = screen.getByRole("button", { name: "打开 JSON 工具 菜单" });

    menuButton.focus();
    expect(menuButton).toHaveFocus();

    await userEvent.keyboard("{Enter}");

    expect(screen.getByRole("menu", { name: "JSON 工具菜单" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "格式化" })).not.toHaveFocus();
  });

  it("JSON 插件在输出为空时禁用复制，生成输出后通过平台写入剪贴板", async () => {
    const writeClipboard = vi.fn(async () => undefined);
    render(<WorkbenchPage platform={bridge({ writeClipboard })} />);

    await userEvent.click(await screen.findByRole("button", { name: "打开插件库" }));
    await userEvent.click(screen.getByRole("button", { name: "添加 JSON 工具" }));
    await userEvent.click(screen.getByRole("button", { name: "关闭插件库" }));

    const copyButton = screen.getByRole("button", { name: "复制输出" });
    expect(copyButton).toBeDisabled();

    fireEvent.change(screen.getByLabelText("JSON 输入"), { target: { value: '{"name":"pwc"}' } });
    await userEvent.click(screen.getByRole("button", { name: "格式化" }));
    await userEvent.click(copyButton);

    expect(writeClipboard).toHaveBeenCalledWith('{\n  "name": "pwc"\n}');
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

      const fileInput = uploadPane.querySelector(".qr-plugin__file-input");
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

    await userEvent.click(await screen.findByRole("button", { name: "打开插件库" }));
    await userEvent.click(screen.getByRole("button", { name: "添加 JSON 工具" }));
    await userEvent.click(screen.getByRole("button", { name: "关闭插件库" }));

    const settingsButton = within(screen.getByRole("banner")).getByRole("button", { name: "打开设置" });
    settingsButton.focus();
    expect(settingsButton).toHaveFocus();

    fireEvent.keyDown(window, { key: "1", code: "Digit1", metaKey: true });

    const workbench = screen.getByLabelText("工作台");
    const card = screen.getByLabelText("JSON 工具卡片");
    expect(document.activeElement === workbench || document.activeElement === card).toBe(true);
  });

  it("可以切换布局编辑模式并触发重置布局保存", async () => {
    const saveAppState = vi.fn(async () => undefined);
    const platform = bridge({ saveAppState });

    render(<WorkbenchPage platform={platform} />);

    await userEvent.click(await screen.findByRole("button", { name: "进入布局编辑" }));

    expect(screen.getByRole("button", { name: "退出布局编辑" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "重置布局" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "重置布局" }));

    expect(saveAppState).toHaveBeenCalledTimes(1);
  });

  it("编辑模式给网格传入拖拽句柄和交互区域取消选择器", async () => {
    render(<WorkbenchPage platform={bridge()} />);

    await userEvent.click(await screen.findByRole("button", { name: "打开插件库" }));
    await userEvent.click(screen.getByRole("button", { name: "添加 JSON 工具" }));
    await userEvent.click(screen.getByRole("button", { name: "关闭插件库" }));

    expect(gridLayoutProps.current?.isDraggable).toBe(false);
    expect(gridLayoutProps.current?.isResizable).toBe(false);

    await userEvent.click(screen.getByRole("button", { name: "进入布局编辑" }));

    expect(screen.getByTestId("grid-layout")).toBeInTheDocument();
    expect(gridLayoutProps.current?.isDraggable).toBe(true);
    expect(gridLayoutProps.current?.isResizable).toBe(true);
    expect(gridLayoutProps.current?.draggableHandle).toBe(".plugin-card__drag-handle");
    expect(gridLayoutProps.current?.draggableCancel).toBe(
      ".plugin-card__menu-wrap, .plugin-card__body, input, textarea, select, option, [role='menu'], [role='menuitem']",
    );
    expect(screen.getByRole("button", { name: "拖动 JSON 工具" })).toHaveAttribute("title", "拖动 JSON 工具");
  });

  it("编辑模式给网格传入带 ref 的标准 resize handle", async () => {
    render(<WorkbenchPage platform={bridge()} />);

    await userEvent.click(await screen.findByRole("button", { name: "打开插件库" }));
    await userEvent.click(screen.getByRole("button", { name: "添加 JSON 工具" }));
    await userEvent.click(screen.getByRole("button", { name: "关闭插件库" }));
    await userEvent.click(screen.getByRole("button", { name: "进入布局编辑" }));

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
