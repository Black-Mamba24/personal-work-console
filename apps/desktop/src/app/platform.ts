import { invoke } from "@tauri-apps/api/core";
import { readImage, writeText } from "@tauri-apps/plugin-clipboard-manager";
import {
  isPermissionGranted,
  requestPermission,
} from "@tauri-apps/plugin-notification";
import { decodeAppState, type AppState, type HealthReminderRule } from "@pwc/storage";

export type NotificationPermissionStatus = "granted" | "denied" | "prompt";

export type HealthReminderRuntimeSnapshot = {
  version: number;
  rules: HealthReminderRule[];
  notificationsSentDelta: number;
  notificationFailuresDelta: number;
  foregroundAlerts: HealthReminderForegroundAlert[];
  runtimeError: string | null;
};

export type ClipboardImageData = {
  rgba: Uint8Array;
  width: number;
  height: number;
};

export type HealthReminderForegroundAlert = {
  ruleId: string;
  title: string;
  message: string;
  triggeredAt: string;
};

export function resolveNotificationPermissionStatus(
  granted: boolean,
  permission: NotificationPermission | undefined,
): NotificationPermissionStatus {
  if (granted || permission === "granted") {
    return "granted";
  }

  if (permission === "denied") {
    return "denied";
  }

  return "prompt";
}

export interface PlatformBridge {
  loadAppState(): Promise<AppState | null>;
  saveAppState(state: AppState): Promise<void>;
  getDataFilePath(): Promise<string>;
  getNotificationPermissionStatus(): Promise<NotificationPermissionStatus>;
  requestNotificationPermission(): Promise<NotificationPermissionStatus>;
  syncHealthReminderRules(version: number, rules: HealthReminderRule[]): Promise<void>;
  takeHealthReminderRuntimeSnapshot(): Promise<HealthReminderRuntimeSnapshot>;
  clearHealthReminderRuntimeError(): Promise<void>;
  readClipboardImage(): Promise<ClipboardImageData | null>;
  syncHealthReminderWindowState(foregroundVisible: boolean): Promise<void>;
  writeClipboard(text: string): Promise<void>;
}

function getWindowNotificationPermission(): NotificationPermission | undefined {
  return typeof window !== "undefined" && "Notification" in window
    ? window.Notification.permission
    : undefined;
}

export function createTauriPlatformBridge(): PlatformBridge {
  return {
    async loadAppState() {
      const raw = await invoke<string | null>("load_app_state");
      return raw === null ? null : decodeAppState(raw);
    },
    async saveAppState(state) {
      await invoke("save_app_state", { stateJson: JSON.stringify(state) });
    },
    async getDataFilePath() {
      return invoke<string>("get_data_file_path");
    },
    async getNotificationPermissionStatus() {
      const granted = await isPermissionGranted();
      return resolveNotificationPermissionStatus(granted, getWindowNotificationPermission());
    },
    async requestNotificationPermission() {
      const permission = await requestPermission();
      return resolveNotificationPermissionStatus(permission === "granted", permission);
    },
    async syncHealthReminderRules(version, rules) {
      await invoke("sync_health_reminder_rules", {
        version,
        rulesJson: JSON.stringify(rules),
      });
    },
    async takeHealthReminderRuntimeSnapshot() {
      return invoke<HealthReminderRuntimeSnapshot>("take_health_reminder_runtime_snapshot");
    },
    async clearHealthReminderRuntimeError() {
      await invoke("clear_health_reminder_runtime_error");
    },
    async readClipboardImage() {
      try {
        const image = await readImage();
        const [rgba, size] = await Promise.all([image.rgba(), image.size()]);
        return { rgba, width: size.width, height: size.height };
      } catch {
        return null;
      }
    },
    async syncHealthReminderWindowState(foregroundVisible) {
      await invoke("sync_health_reminder_window_state", { foregroundVisible });
    },
    async writeClipboard(text) {
      await writeText(text);
    },
  };
}
