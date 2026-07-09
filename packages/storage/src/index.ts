import type { LayoutItem, PluginInstance } from "@pwc/plugin-contract";

export type HealthReminderRule = {
  id: string;
  pluginInstanceId: string;
  enabled: boolean;
  mode: "interval" | "fixed-time";
  title: string;
  message: string;
  intervalMinutes: number | null;
  fixedTime: string | null;
  lastTriggeredAt: string | null;
  nextTriggerAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type DiagnosticCounters = {
  pluginInstancesAdded: number;
  layoutSaves: number;
  healthNotificationsSent: number;
  jsonFormatOperations: number;
  jsonCompressOperations: number;
  qrGenerateOperations: number;
  qrDecodeOperations: number;
  notificationPermissionFailures: number;
};

export type AppState = {
  workspace: {
    id: "main";
    name: "个人工作台";
    createdAt: string;
    updatedAt: string;
  };
  pluginInstances: PluginInstance[];
  layout: LayoutItem[];
  healthReminderRules: HealthReminderRule[];
  diagnostics: DiagnosticCounters;
};

export interface StorageAdapter {
  load(): Promise<AppState | null>;
  save(state: AppState): Promise<void>;
}

export function createEmptyAppState(nowIso: string): AppState {
  return {
    workspace: {
      id: "main",
      name: "个人工作台",
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    pluginInstances: [],
    layout: [],
    healthReminderRules: [],
    diagnostics: {
      pluginInstancesAdded: 0,
      layoutSaves: 0,
      healthNotificationsSent: 0,
      jsonFormatOperations: 0,
      jsonCompressOperations: 0,
      qrGenerateOperations: 0,
      qrDecodeOperations: 0,
      notificationPermissionFailures: 0,
    },
  };
}

export class MemoryStorageAdapter implements StorageAdapter {
  private state: AppState | null = null;

  async load(): Promise<AppState | null> {
    return this.state;
  }

  async save(state: AppState): Promise<void> {
    this.state = state;
  }
}
