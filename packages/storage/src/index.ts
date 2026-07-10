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

const diagnosticKeys: Array<keyof DiagnosticCounters> = [
  "pluginInstancesAdded",
  "layoutSaves",
  "healthNotificationsSent",
  "jsonFormatOperations",
  "jsonCompressOperations",
  "qrGenerateOperations",
  "qrDecodeOperations",
  "notificationPermissionFailures",
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isLayoutItem(value: unknown): value is LayoutItem {
  return (
    isRecord(value) &&
    typeof value.instanceId === "string" &&
    typeof value.x === "number" &&
    typeof value.y === "number" &&
    typeof value.w === "number" &&
    typeof value.h === "number" &&
    typeof value.minW === "number" &&
    typeof value.minH === "number" &&
    (value.maxW === undefined || typeof value.maxW === "number") &&
    (value.maxH === undefined || typeof value.maxH === "number")
  );
}

function isPluginInstance(value: unknown): value is PluginInstance {
  return (
    isRecord(value) &&
    typeof value.instanceId === "string" &&
    (value.pluginId === "health-reminder" ||
      value.pluginId === "json-tools" ||
      value.pluginId === "qr-code-generator") &&
    typeof value.title === "string" &&
    typeof value.enabled === "boolean" &&
    typeof value.visibleOnWorkbench === "boolean" &&
    isRecord(value.config) &&
    (value.lastLayout === null || isLayoutItem(value.lastLayout)) &&
    typeof value.createdAt === "string" &&
    typeof value.updatedAt === "string"
  );
}

function isHealthReminderRule(value: unknown): value is HealthReminderRule {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.pluginInstanceId === "string" &&
    typeof value.enabled === "boolean" &&
    (value.mode === "interval" || value.mode === "fixed-time") &&
    typeof value.title === "string" &&
    typeof value.message === "string" &&
    (value.intervalMinutes === null || typeof value.intervalMinutes === "number") &&
    (value.fixedTime === null || typeof value.fixedTime === "string") &&
    (value.lastTriggeredAt === null || typeof value.lastTriggeredAt === "string") &&
    (value.nextTriggerAt === null || typeof value.nextTriggerAt === "string") &&
    typeof value.createdAt === "string" &&
    typeof value.updatedAt === "string"
  );
}

function hasCoreAppStateShape(value: unknown): value is Omit<AppState, "diagnostics"> & {
  diagnostics?: unknown;
} {
  return (
    isRecord(value) &&
    isRecord(value.workspace) &&
    value.workspace.id === "main" &&
    typeof value.workspace.name === "string" &&
    typeof value.workspace.createdAt === "string" &&
    typeof value.workspace.updatedAt === "string" &&
    Array.isArray(value.pluginInstances) &&
    value.pluginInstances.every(isPluginInstance) &&
    Array.isArray(value.layout) &&
    value.layout.every(isLayoutItem) &&
    Array.isArray(value.healthReminderRules) &&
    value.healthReminderRules.every(isHealthReminderRule)
  );
}

function decodeDiagnostics(value: unknown): DiagnosticCounters {
  const source = isRecord(value) ? value : {};
  const result = createEmptyAppState("1970-01-01T00:00:00.000Z").diagnostics;

  for (const key of diagnosticKeys) {
    const candidate = source[key];
    if (typeof candidate === "number" && Number.isFinite(candidate) && candidate >= 0) {
      result[key] = candidate;
    }
  }

  return result;
}

export function decodeAppState(raw: string): AppState {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error("本地状态文件无法解析");
  }

  if (!hasCoreAppStateShape(value)) {
    throw new Error("本地状态文件结构无效");
  }

  return {
    workspace: value.workspace,
    pluginInstances: value.pluginInstances,
    layout: value.layout,
    healthReminderRules: value.healthReminderRules,
    diagnostics: decodeDiagnostics(value.diagnostics),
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
