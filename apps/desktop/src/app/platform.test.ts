import { beforeEach, describe, expect, it, vi } from "vitest";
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

describe("createTauriPlatformBridge", () => {
  beforeEach(() => {
    invoke.mockReset();
    writeText.mockReset();
    isPermissionGranted.mockReset();
    requestPermission.mockReset();
    sendNotification.mockReset();
    setNotificationPermission("default");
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
});
