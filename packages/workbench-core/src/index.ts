import {
  getBuiltInPluginManifest,
  type LayoutItem,
  type PluginId,
  type PluginInstance,
} from "@pwc/plugin-contract";
import type { AppState } from "@pwc/storage";

function createLayoutItem(
  instanceId: string,
  pluginId: PluginId,
  x: number,
  y: number,
): LayoutItem {
  const manifest = getBuiltInPluginManifest(pluginId);

  return {
    instanceId,
    x,
    y,
    w: manifest.layout.defaultW,
    h: manifest.layout.defaultH,
    minW: manifest.layout.minW,
    minH: manifest.layout.minH,
    maxW: manifest.layout.maxW,
    maxH: manifest.layout.maxH,
  };
}

function cloneLayoutItem(layoutItem: LayoutItem): LayoutItem {
  return {
    ...layoutItem,
  };
}

function getBottom(layout: LayoutItem[]): number {
  return layout.reduce((max, item) => Math.max(max, item.y + item.h), 0);
}

function isOverlapping(a: LayoutItem, b: LayoutItem): boolean {
  const horizontalSeparated = a.x + a.w <= b.x || b.x + b.w <= a.x;
  const verticalSeparated = a.y + a.h <= b.y || b.y + b.h <= a.y;

  return !horizontalSeparated && !verticalSeparated;
}

function placeLayoutItem(layout: LayoutItem[], preferred: LayoutItem): LayoutItem {
  if (layout.every((item) => !isOverlapping(item, preferred))) {
    return preferred;
  }

  return {
    ...preferred,
    x: 0,
    y: getBottom(layout),
  };
}

function updateWorkspace(state: AppState, nowIso: string): AppState["workspace"] {
  return {
    ...state.workspace,
    updatedAt: nowIso,
  };
}

function isSameLayout(a: LayoutItem | null, b: LayoutItem): boolean {
  if (!a) {
    return false;
  }

  return (
    a.instanceId === b.instanceId &&
    a.x === b.x &&
    a.y === b.y &&
    a.w === b.w &&
    a.h === b.h &&
    a.minW === b.minW &&
    a.minH === b.minH &&
    a.maxW === b.maxW &&
    a.maxH === b.maxH
  );
}

export function createDefaultPluginInstance(pluginId: PluginId, nowIso: string): PluginInstance {
  const manifest = getBuiltInPluginManifest(pluginId);

  return {
    instanceId: `${pluginId}-main`,
    pluginId,
    title: manifest.name,
    enabled: true,
    visibleOnWorkbench: true,
    config: {},
    lastLayout: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export function addOrRestorePlugin(state: AppState, pluginId: PluginId, nowIso: string): AppState {
  const existingInstance = state.pluginInstances.find((item) => item.pluginId === pluginId);

  if (existingInstance?.visibleOnWorkbench) {
    return state;
  }

  if (existingInstance) {
    const layoutItem = placeLayoutItem(
      state.layout,
      existingInstance.lastLayout ?? createLayoutItem(existingInstance.instanceId, pluginId, 0, 0),
    );

    return {
      ...state,
      workspace: updateWorkspace(state, nowIso),
      pluginInstances: state.pluginInstances.map((item) =>
        item.instanceId === existingInstance.instanceId
          ? {
              ...item,
              visibleOnWorkbench: true,
              lastLayout: layoutItem,
              updatedAt: nowIso,
            }
          : item,
      ),
      layout: [...state.layout, layoutItem],
    };
  }

  const instance = createDefaultPluginInstance(pluginId, nowIso);
  const layoutItem = placeLayoutItem(state.layout, createLayoutItem(instance.instanceId, pluginId, 0, 0));

  return {
    ...state,
    workspace: updateWorkspace(state, nowIso),
    pluginInstances: [
      ...state.pluginInstances,
      {
        ...instance,
        lastLayout: layoutItem,
      },
    ],
    layout: [...state.layout, layoutItem],
    diagnostics: {
      ...state.diagnostics,
      pluginInstancesAdded: state.diagnostics.pluginInstancesAdded + 1,
    },
  };
}

export function removePluginFromWorkbench(
  state: AppState,
  instanceId: string,
  nowIso: string,
): AppState {
  const currentLayout = state.layout.find((item) => item.instanceId === instanceId);
  const targetInstance = state.pluginInstances.find((item) => item.instanceId === instanceId);

  if (!targetInstance || !targetInstance.visibleOnWorkbench) {
    return state;
  }

  return {
    ...state,
    workspace: updateWorkspace(state, nowIso),
    pluginInstances: state.pluginInstances.map((item) =>
      item.instanceId === instanceId
        ? {
            ...item,
            visibleOnWorkbench: false,
            lastLayout: currentLayout ?? item.lastLayout,
            updatedAt: nowIso,
          }
        : item,
    ),
    layout: state.layout.filter((item) => item.instanceId !== instanceId),
  };
}

export function updateLayout(state: AppState, layout: LayoutItem[], nowIso: string): AppState {
  const visibleInstances = state.pluginInstances.filter((item) => item.visibleOnWorkbench);
  const visibleInstanceIds = new Set(visibleInstances.map((item) => item.instanceId));
  const currentLayoutByInstanceId = new Map(
    state.layout.map((item) => [item.instanceId, item] as const),
  );
  const incomingLayoutByInstanceId = new Map(
    layout
      .filter((item) => visibleInstanceIds.has(item.instanceId))
      .map((item) => [item.instanceId, cloneLayoutItem(item)] as const),
  );
  const nextLayout: LayoutItem[] = [];
  const nextLastLayoutByInstanceId = new Map<string, LayoutItem>();

  for (const instance of visibleInstances) {
    const incomingLayout = incomingLayoutByInstanceId.get(instance.instanceId);
    const currentLayout = currentLayoutByInstanceId.get(instance.instanceId);
    const fallbackLayout =
      currentLayout ??
      instance.lastLayout ??
      placeLayoutItem(nextLayout, createLayoutItem(instance.instanceId, instance.pluginId, 0, 0));
    const resolvedLayout = cloneLayoutItem(incomingLayout ?? fallbackLayout);

    nextLayout.push(resolvedLayout);
    nextLastLayoutByInstanceId.set(instance.instanceId, cloneLayoutItem(resolvedLayout));
  }

  return {
    ...state,
    workspace: updateWorkspace(state, nowIso),
    pluginInstances: state.pluginInstances.map((item) => {
      const nextLastLayout = nextLastLayoutByInstanceId.get(item.instanceId);

      if (!nextLastLayout) {
        return item;
      }

      if (isSameLayout(item.lastLayout, nextLastLayout)) {
        return item;
      }

      return {
        ...item,
        lastLayout: nextLastLayout,
        updatedAt: nowIso,
      };
    }),
    layout: nextLayout,
    diagnostics: {
      ...state.diagnostics,
      layoutSaves: state.diagnostics.layoutSaves + 1,
    },
  };
}

export function resetLayout(state: AppState, nowIso: string): AppState {
  const nextLayout: LayoutItem[] = [];

  const pluginInstances = state.pluginInstances.map((item) => {
    if (!item.visibleOnWorkbench) {
      return item;
    }

    const layoutItem = placeLayoutItem(
      nextLayout,
      createLayoutItem(item.instanceId, item.pluginId, 0, 0),
    );
    nextLayout.push(layoutItem);

    return {
      ...item,
      lastLayout: layoutItem,
      updatedAt: nowIso,
    };
  });

  return {
    ...state,
    workspace: updateWorkspace(state, nowIso),
    pluginInstances,
    layout: nextLayout,
    diagnostics: {
      ...state.diagnostics,
      layoutSaves: state.diagnostics.layoutSaves + 1,
    },
  };
}

export function getPluginDrawerStatus(
  state: AppState,
  pluginId: PluginId,
): "not-added" | "visible" | "hidden" {
  const instance = state.pluginInstances.find((item) => item.pluginId === pluginId);

  if (!instance) {
    return "not-added";
  }

  return instance.visibleOnWorkbench ? "visible" : "hidden";
}
