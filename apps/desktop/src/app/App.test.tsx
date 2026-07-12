import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createEmptyAppState } from "@pwc/storage";
import { App } from "./App";
import type { PlatformBridge } from "./platform";

function bridge(): PlatformBridge {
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
  };
}

describe("App", () => {
  it("启动后第一屏展示工作台壳层", async () => {
    render(<App platform={bridge()} />);

    expect(await screen.findByLabelText("工作台")).toBeInTheDocument();
    const toolbar = screen.getByRole("banner");

    expect(within(toolbar).getByRole("button", { name: "打开插件库" })).toBeInTheDocument();
    expect(within(toolbar).queryByRole("button", { name: /布局编辑/ })).not.toBeInTheDocument();
    expect(within(toolbar).queryByRole("button", { name: "打开设置" })).not.toBeInTheDocument();
  });
});
