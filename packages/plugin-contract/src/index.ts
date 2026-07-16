export type PluginId =
  | "health-reminder"
  | "json-tools"
  | "qr-code-generator"
  | "ai-news"
  | "github-trending";

export type PluginPermission =
  | "notification:send"
  | "clipboard:write"
  | "file:read:user-selected";

export type PluginManifest = {
  id: PluginId;
  name: string;
  version: string;
  kind: "builtin";
  layout: {
    defaultW: number;
    defaultH: number;
    minW: number;
    minH: number;
    maxW?: number;
    maxH?: number;
  };
  permissions: PluginPermission[];
};

export type LayoutItem = {
  instanceId: string;
  locked: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
  minW: number;
  minH: number;
  maxW?: number;
  maxH?: number;
};

export type PluginInstance = {
  instanceId: string;
  pluginId: PluginId;
  title: string;
  enabled: boolean;
  visibleOnWorkbench: boolean;
  config: Record<string, unknown>;
  lastLayout: LayoutItem | null;
  createdAt: string;
  updatedAt: string;
};

export const builtInPluginManifests: PluginManifest[] = [
  {
    id: "health-reminder",
    name: "健康提醒",
    version: "0.1.0",
    kind: "builtin",
    layout: { defaultW: 4, defaultH: 3, minW: 3, minH: 2, maxW: 8, maxH: 8 },
    permissions: ["notification:send"],
  },
  {
    id: "json-tools",
    name: "JSON 工具",
    version: "0.1.0",
    kind: "builtin",
    layout: { defaultW: 4, defaultH: 3, minW: 3, minH: 2, maxW: 8, maxH: 8 },
    permissions: ["clipboard:write"],
  },
  {
    id: "qr-code-generator",
    name: "二维码生成器",
    version: "0.1.0",
    kind: "builtin",
    layout: { defaultW: 4, defaultH: 4, minW: 3, minH: 3, maxW: 8, maxH: 8 },
    permissions: ["file:read:user-selected", "clipboard:write"],
  },
  {
    id: "ai-news",
    name: "AI资讯",
    version: "0.1.0",
    kind: "builtin",
    layout: { defaultW: 6, defaultH: 5, minW: 4, minH: 3, maxW: 12, maxH: 8 },
    permissions: [],
  },
  {
    id: "github-trending",
    name: "GitHub趋势",
    version: "0.1.0",
    kind: "builtin",
    layout: { defaultW: 6, defaultH: 5, minW: 4, minH: 3, maxW: 12, maxH: 8 },
    permissions: [],
  },
];

export function getBuiltInPluginManifest(pluginId: PluginId): PluginManifest {
  const manifest = builtInPluginManifests.find((item) => item.id === pluginId);
  if (!manifest) {
    throw new Error(`未知内置插件: ${pluginId}`);
  }
  return manifest;
}
