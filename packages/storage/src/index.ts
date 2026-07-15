import {
  getBuiltInPluginManifest,
  type LayoutItem,
  type PluginInstance,
} from "@pwc/plugin-contract";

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

type StoredLayoutItem = Omit<LayoutItem, "locked"> & { locked?: boolean };

type StoredPluginInstance = Omit<PluginInstance, "lastLayout"> & {
  lastLayout: StoredLayoutItem | null;
};

type StoredAppState = Omit<AppState, "pluginInstances" | "layout" | "diagnostics"> & {
  pluginInstances: StoredPluginInstance[];
  layout: StoredLayoutItem[];
  diagnostics?: unknown;
};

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

function isStoredLayoutItem(value: unknown): value is StoredLayoutItem {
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
    (value.maxH === undefined || typeof value.maxH === "number") &&
    (value.locked === undefined || typeof value.locked === "boolean")
  );
}

function normalizeLayoutItem(value: StoredLayoutItem): LayoutItem {
  return { ...value, locked: value.locked ?? true };
}

function normalizePluginLayoutItem(
  value: StoredLayoutItem,
  pluginId: PluginInstance["pluginId"] | undefined,
): LayoutItem {
  const layout = normalizeLayoutItem(value);
  if (pluginId !== "ai-news") {
    return layout;
  }

  const bounds = getBuiltInPluginManifest(pluginId).layout;
  return { ...layout, minH: bounds.minH, maxW: bounds.maxW };
}

function isPluginInstance(value: unknown): value is StoredPluginInstance {
  return (
    isRecord(value) &&
    typeof value.instanceId === "string" &&
    (value.pluginId === "health-reminder" ||
      value.pluginId === "json-tools" ||
      value.pluginId === "qr-code-generator" ||
      value.pluginId === "ai-news" ||
      value.pluginId === "github-trending") &&
    typeof value.title === "string" &&
    typeof value.enabled === "boolean" &&
    typeof value.visibleOnWorkbench === "boolean" &&
    isRecord(value.config) &&
    (value.lastLayout === null || isStoredLayoutItem(value.lastLayout)) &&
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

function hasCoreAppStateShape(value: unknown): value is StoredAppState {
  return (
    isRecord(value) &&
    isRecord(value.workspace) &&
    value.workspace.id === "main" &&
    value.workspace.name === "个人工作台" &&
    typeof value.workspace.createdAt === "string" &&
    typeof value.workspace.updatedAt === "string" &&
    Array.isArray(value.pluginInstances) &&
    value.pluginInstances.every(isPluginInstance) &&
    Array.isArray(value.layout) &&
    value.layout.every(isStoredLayoutItem) &&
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

  const pluginIdByInstanceId = new Map(
    value.pluginInstances.map((instance) => [instance.instanceId, instance.pluginId] as const),
  );

  return {
    workspace: value.workspace,
    pluginInstances: value.pluginInstances.map((instance) => ({
      ...instance,
      lastLayout:
        instance.lastLayout === null
          ? null
          : normalizePluginLayoutItem(instance.lastLayout, instance.pluginId),
    })),
    layout: value.layout.map((item) =>
      normalizePluginLayoutItem(item, pluginIdByInstanceId.get(item.instanceId)),
    ),
    healthReminderRules: value.healthReminderRules,
    diagnostics: decodeDiagnostics(value.diagnostics),
  };
}
