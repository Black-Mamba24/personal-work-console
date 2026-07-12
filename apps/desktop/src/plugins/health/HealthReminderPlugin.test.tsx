import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { HealthReminderRule } from "@pwc/storage";
import type { PlatformBridge } from "../../app/platform";
import { HealthReminderPlugin } from "./HealthReminderPlugin";

function bridge(overrides: Partial<PlatformBridge> = {}): PlatformBridge {
  return {
    loadAppState: vi.fn(async () => null),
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

function intervalRule(): HealthReminderRule {
  return {
    id: "rule-1",
    pluginInstanceId: "health-reminder-main",
    enabled: true,
    mode: "interval",
    title: "站起来",
    message: "喝水走动",
    intervalMinutes: 45,
    fixedTime: null,
    lastTriggeredAt: null,
    nextTriggerAt: new Date(2026, 6, 9, 10, 45, 0, 0).toISOString(),
    createdAt: new Date(2026, 6, 9, 10, 0, 0, 0).toISOString(),
    updatedAt: new Date(2026, 6, 9, 10, 0, 0, 0).toISOString(),
  };
}

describe("HealthReminderPlugin", () => {
  it("只有一个新增提醒入口，点击后打开编辑面板", async () => {
    render(
      <HealthReminderPlugin
        onRulesChange={vi.fn()}
        platform={bridge()}
        rules={[]}
      />,
    );

    expect(screen.getAllByRole("button", { name: "新增提醒" })).toHaveLength(1);
    expect(screen.queryByRole("tablist", { name: "提醒模式" })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "新增提醒" }));

    expect(screen.getByRole("tablist", { name: "提醒模式" })).toBeInTheDocument();
    expect(screen.getByRole("tabpanel", { name: "提醒编辑面板" })).toBeInTheDocument();
  });

  it("模式切换使用分段控件而不是 select", async () => {
    render(
      <HealthReminderPlugin
        onRulesChange={vi.fn()}
        platform={bridge()}
        rules={[]}
      />,
    );

    await userEvent.click(screen.getByRole("button", { name: "新增提醒" }));

    const intervalTab = screen.getByRole("tab", { name: "间隔" });
    const fixedTimeTab = screen.getByRole("tab", { name: "固定时间" });

    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(intervalTab).toHaveAttribute("aria-selected", "true");

    await userEvent.click(fixedTimeTab);

    expect(fixedTimeTab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByLabelText("固定时间")).toBeInTheDocument();
    expect(screen.queryByLabelText("间隔分钟数")).not.toBeInTheDocument();
  });

  it("可以创建间隔提醒", async () => {
    const onRulesChange = vi.fn();

    render(
      <HealthReminderPlugin
        onRulesChange={onRulesChange}
        platform={bridge()}
        rules={[]}
      />,
    );

    await userEvent.click(screen.getByRole("button", { name: "新增提醒" }));
    expect(screen.getByText("分钟")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("提醒标题"), "站起来");
    await userEvent.type(screen.getByLabelText("提醒文案"), "喝水走动");
    await userEvent.clear(screen.getByLabelText("间隔分钟数"));
    await userEvent.type(screen.getByLabelText("间隔分钟数"), "45");
    await userEvent.click(screen.getByRole("button", { name: "保存提醒" }));

    await waitFor(() => expect(onRulesChange).toHaveBeenCalledTimes(1));
    const nextRules = onRulesChange.mock.calls[0]?.[0] as HealthReminderRule[];

    expect(nextRules).toHaveLength(1);
    expect(nextRules[0]).toMatchObject({
      mode: "interval",
      title: "站起来",
      message: "喝水走动",
      intervalMinutes: 45,
      fixedTime: null,
      pluginInstanceId: "health-reminder-main",
    });
  });

  it("内部结构保持平面分区，不回退为多层内嵌卡片", async () => {
    render(
      <HealthReminderPlugin
        onRulesChange={vi.fn()}
        platform={bridge()}
        rules={[intervalRule()]}
      />,
    );

    expect(document.querySelectorAll(".health-reminder__section")).toHaveLength(1);
    expect(document.querySelectorAll(".health-reminder__toolbar")).toHaveLength(1);
    expect(document.querySelectorAll(".health-reminder__rule")).toHaveLength(1);
  });

  it("使用顶部摘要和两行规则且不显示提醒规则标题", async () => {
    render(
      <HealthReminderPlugin
        onRulesChange={vi.fn()}
        platform={bridge()}
        rules={[intervalRule()]}
      />,
    );

    expect(await screen.findByText(/1 条已启用/)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "提醒规则" })).not.toBeInTheDocument();

    const editButton = screen.getByRole("button", { name: "编辑 站起来" });
    const deleteButton = screen.getByRole("button", { name: "删除 站起来" });
    const footer = editButton.closest(".health-reminder__rule-footer");

    expect(footer).not.toBeNull();
    expect(footer).toHaveTextContent("下次触发：");
    expect(footer).toContainElement(deleteButton);
  });

  it("删除规则立即生效且不出现二次确认", async () => {
    const onRulesChange = vi.fn();
    render(
      <HealthReminderPlugin
        onRulesChange={onRulesChange}
        platform={bridge()}
        rules={[intervalRule()]}
      />,
    );

    await userEvent.click(screen.getByRole("button", { name: "删除 站起来" }));

    expect(onRulesChange).toHaveBeenCalledWith([]);
    expect(screen.queryByText("确认删除")).not.toBeInTheDocument();
  });

  it("可以创建固定时间提醒", async () => {
    const onRulesChange = vi.fn();

    render(
      <HealthReminderPlugin
        onRulesChange={onRulesChange}
        platform={bridge()}
        rules={[]}
      />,
    );

    await userEvent.click(screen.getByRole("button", { name: "新增提醒" }));
    await userEvent.click(screen.getByRole("tab", { name: "固定时间" }));
    await userEvent.type(screen.getByLabelText("提醒标题"), "复盘");
    await userEvent.type(screen.getByLabelText("提醒文案"), "收尾");
    await userEvent.clear(screen.getByLabelText("固定时间"));
    await userEvent.type(screen.getByLabelText("固定时间"), "18:30");
    await userEvent.click(screen.getByRole("button", { name: "保存提醒" }));

    await waitFor(() => expect(onRulesChange).toHaveBeenCalledTimes(1));
    const nextRules = onRulesChange.mock.calls[0]?.[0] as HealthReminderRule[];

    expect(nextRules).toHaveLength(1);
    expect(nextRules[0]).toMatchObject({
      mode: "fixed-time",
      title: "复盘",
      message: "收尾",
      intervalMinutes: null,
      fixedTime: "18:30",
      pluginInstanceId: "health-reminder-main",
    });
  });

  it("通知权限不可用时展示明确提示", async () => {
    render(
      <HealthReminderPlugin
        onRulesChange={vi.fn()}
        platform={bridge({
          getNotificationPermissionStatus: vi.fn(async () => "denied" as const),
        })}
        rules={[intervalRule()]}
      />,
    );

    expect(await screen.findByText("通知权限不可用")).toBeInTheDocument();
    expect(
      screen.getByText("请在系统设置 > 通知中允许花生桌面发送通知。"),
    ).toBeInTheDocument();
  });

  it("通知状态为 prompt 时允许用户显式开启通知", async () => {
    const requestNotificationPermission = vi.fn(async () => "granted" as const);

    render(
      <HealthReminderPlugin
        onRulesChange={vi.fn()}
        platform={bridge({
          getNotificationPermissionStatus: vi.fn(async () => "prompt" as const),
          requestNotificationPermission,
        })}
        rules={[intervalRule()]}
      />,
    );

    await userEvent.click(await screen.findByRole("button", { name: "开启通知" }));

    expect(requestNotificationPermission).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByText("通知权限尚未开启")).not.toBeInTheDocument());
  });

  it("重新读取到已授权状态时通知上层清除运行时错误", async () => {
    const onNotificationPermissionGranted = vi.fn();
    render(
      <HealthReminderPlugin
        notificationRuntimeError="旧的通知错误"
        onNotificationPermissionGranted={onNotificationPermissionGranted}
        onRulesChange={vi.fn()}
        platform={bridge()}
        rules={[]}
      />,
    );

    await waitFor(() => expect(onNotificationPermissionGranted).toHaveBeenCalledTimes(1));
  });

  it("请求通知权限失败时不静默失败", async () => {
    render(
      <HealthReminderPlugin
        onRulesChange={vi.fn()}
        platform={bridge({
          getNotificationPermissionStatus: vi.fn(async () => "prompt" as const),
          requestNotificationPermission: vi.fn(async () => {
            throw new Error("permission request failed");
          }),
        })}
        rules={[intervalRule()]}
      />,
    );

    await userEvent.click(await screen.findByRole("button", { name: "开启通知" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("无法请求通知权限");
  });

  it("权限查询失败时显示可见错误", async () => {
    render(
      <HealthReminderPlugin
        onRulesChange={vi.fn()}
        platform={bridge({
          getNotificationPermissionStatus: vi.fn(async () => {
            throw new Error("query failed");
          }),
        })}
        rules={[]}
      />,
    );

    expect(await screen.findByText("无法读取通知权限，请重试")).toBeInTheDocument();
  });

  it("权限正常但通知发送失败时显示运行时错误", async () => {
    render(
      <HealthReminderPlugin
        notificationRuntimeError="提醒已到期，但通知发送失败，请检查系统通知权限"
        onRulesChange={vi.fn()}
        platform={bridge()}
        rules={[intervalRule()]}
      />,
    );

    expect(
      await screen.findByText("提醒已到期，但通知发送失败，请检查系统通知权限"),
    ).toBeInTheDocument();
  });
});
