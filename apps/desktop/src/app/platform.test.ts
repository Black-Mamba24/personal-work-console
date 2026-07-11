import { beforeEach, describe, expect, it, vi } from "vitest";
import type { HealthReminderRule } from "@pwc/storage";
import { createTauriPlatformBridge } from "./platform";

const {
  invoke,
  writeText,
  isPermissionGranted,
  requestPermission,
  sendNotification,
} = vi.hoisted(() => ({
  invoke: vi.fn(),
  writeText: vi.fn(),
  isPermissionGranted: vi.fn(),
  requestPermission: vi.fn(),
  sendNotification: vi.fn(),
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke,
}));

vi.mock("@tauri-apps/plugin-clipboard-manager", () => ({
  writeText,
}));

vi.mock("@tauri-apps/plugin-notification", () => ({
  isPermissionGranted,
  requestPermission,
  sendNotification,
}));

function setNotificationPermission(permission: NotificationPermission) {
  class MockNotification {
    static permission = permission;
  }

  Object.defineProperty(window, "Notification", {
    configurable: true,
    value: MockNotification,
  });
}

function intervalRule(): HealthReminderRule {
  return {
    id: "rule-1",
    pluginInstanceId: "health-reminder-main",
    enabled: true,
    mode: "interval",
    title: "站起来",
    message: "喝水走动",
    intervalMinutes: 1,
    fixedTime: null,
    lastTriggeredAt: null,
    nextTriggerAt: "2026-07-11T10:01:00.000Z",
    createdAt: "2026-07-11T10:00:00.000Z",
    updatedAt: "2026-07-11T10:00:00.000Z",
  };
}

describe("createTauriPlatformBridge", () => {
  beforeEach(() => {
    invoke.mockReset();
    writeText.mockReset();
    isPermissionGranted.mockReset();
    requestPermission.mockReset();
    sendNotification.mockReset();
    setNotificationPermission("default");
  });

  it("本地状态 JSON 损坏时拒绝加载", async () => {
    invoke.mockResolvedValue("{bad");

    const bridge = createTauriPlatformBridge();

    await expect(bridge.loadAppState()).rejects.toThrow("本地状态文件无法解析");
  });

  it("本地状态文件为空时拒绝加载", async () => {
    invoke.mockResolvedValue("");

    const bridge = createTauriPlatformBridge();

    await expect(bridge.loadAppState()).rejects.toThrow("本地状态文件无法解析");
  });

  it("读取通知权限状态时不会触发系统授权请求", async () => {
    isPermissionGranted.mockResolvedValue(false);
    requestPermission.mockResolvedValue("granted");
    setNotificationPermission("default");

    const bridge = createTauriPlatformBridge();

    await expect(bridge.getNotificationPermissionStatus()).resolves.toBe("prompt");
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it("未授权且系统状态为 denied 时返回 denied", async () => {
    isPermissionGranted.mockResolvedValue(false);
    setNotificationPermission("denied");

    const bridge = createTauriPlatformBridge();

    await expect(bridge.getNotificationPermissionStatus()).resolves.toBe("denied");
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it("由用户操作请求通知权限并返回 granted", async () => {
    requestPermission.mockResolvedValue("granted");

    const bridge = createTauriPlatformBridge();

    await expect(bridge.requestNotificationPermission()).resolves.toBe("granted");
    expect(requestPermission).toHaveBeenCalledTimes(1);
  });

  it("用户拒绝通知权限时返回 denied", async () => {
    requestPermission.mockResolvedValue("denied");

    const bridge = createTauriPlatformBridge();

    await expect(bridge.requestNotificationPermission()).resolves.toBe("denied");
  });

  it("发送通知前若权限不是 granted 则拒绝并且不调用底层通知 API", async () => {
    isPermissionGranted.mockResolvedValue(false);
    setNotificationPermission("default");

    const bridge = createTauriPlatformBridge();

    await expect(
      bridge.sendDesktopNotification({ title: "站起来", body: "喝水走动" }),
    ).rejects.toThrow("Desktop notification permission is not granted.");
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it("底层同步抛错时透传为 rejected Promise", async () => {
    isPermissionGranted.mockResolvedValue(true);
    setNotificationPermission("granted");
    sendNotification.mockImplementation(() => {
      throw new Error("sync failure");
    });

    const bridge = createTauriPlatformBridge();

    await expect(
      bridge.sendDesktopNotification({ title: "站起来", body: "喝水走动" }),
    ).rejects.toThrow("sync failure");
  });

  it("同步完整健康提醒规则到原生调度器", async () => {
    invoke.mockResolvedValue(undefined);
    const rules = [intervalRule()];

    await createTauriPlatformBridge().syncHealthReminderRules(3, rules);

    expect(invoke).toHaveBeenCalledWith("sync_health_reminder_rules", {
      version: 3,
      rulesJson: JSON.stringify(rules),
    });
  });

  it("读取原生运行时快照", async () => {
    const snapshot = {
      version: 3,
      rules: [intervalRule()],
      notificationsSentDelta: 1,
      notificationFailuresDelta: 0,
      runtimeError: null,
    };
    invoke.mockResolvedValue(snapshot);

    await expect(
      createTauriPlatformBridge().takeHealthReminderRuntimeSnapshot(),
    ).resolves.toEqual(snapshot);
    expect(invoke).toHaveBeenCalledWith("take_health_reminder_runtime_snapshot");
  });

  it("清除原生运行时错误", async () => {
    invoke.mockResolvedValue(undefined);

    await createTauriPlatformBridge().clearHealthReminderRuntimeError();

    expect(invoke).toHaveBeenCalledWith("clear_health_reminder_runtime_error");
  });
});
