import { invoke } from "@tauri-apps/api/core";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from "@tauri-apps/plugin-notification";
import { decodeAppState, type AppState } from "@pwc/storage";

export type NotificationPayload = {
  title: string;
  body: string;
};

export type NotificationPermissionStatus = "granted" | "denied" | "prompt";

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
  sendDesktopNotification(payload: NotificationPayload): Promise<void>;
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
    async sendDesktopNotification(payload) {
      const permissionStatus = resolveNotificationPermissionStatus(
        await isPermissionGranted(),
        getWindowNotificationPermission(),
      );

      if (permissionStatus !== "granted") {
        throw new Error("Desktop notification permission is not granted.");
      }

      sendNotification({ title: payload.title, body: payload.body });
    },
    async writeClipboard(text) {
      await writeText(text);
    },
  };
}
