import { describe, expect, it } from "vitest";
import { createEmptyAppState } from "@pwc/storage";
import {
  addOrRestorePlugin,
  createDefaultPluginInstance,
  getPluginDrawerStatus,
  removePluginFromWorkbench,
  resetLayout,
  setPluginLayoutLocked,
  updateLayout,
} from "./index";

const now = "2026-07-09T00:00:00.000Z";
const later = "2026-07-09T00:10:00.000Z";

describe("workbench core", () => {
  it("创建默认实例时使用 manifest 标题和默认实例 ID", () => {
    expect(createDefaultPluginInstance("json-tools", now)).toMatchObject({
      instanceId: "json-tools-main",
      pluginId: "json-tools",
      title: "JSON 工具",
      enabled: true,
      visibleOnWorkbench: true,
      config: {},
      lastLayout: null,
    });
  });

  it("添加内置插件时创建默认实例和布局", () => {
    const state = addOrRestorePlugin(createEmptyAppState(now), "json-tools", now);

    expect(state.pluginInstances).toHaveLength(1);
    expect(state.pluginInstances[0]).toMatchObject({
      instanceId: "json-tools-main",
      pluginId: "json-tools",
      visibleOnWorkbench: true,
    });
    expect(state.layout[0]).toMatchObject({ instanceId: "json-tools-main", w: 4, h: 3 });
    expect(state.diagnostics.pluginInstancesAdded).toBe(1);
  });

  it("新插件默认解锁", () => {
    const state = addOrRestorePlugin(createEmptyAppState(now), "json-tools", now);

    expect(state.layout[0].locked).toBe(false);
    expect(state.pluginInstances[0].lastLayout?.locked).toBe(false);
  });

  it("切换锁定会同步 layout 与 lastLayout", () => {
    const added = addOrRestorePlugin(createEmptyAppState(now), "json-tools", now);
    const locked = setPluginLayoutLocked(added, "json-tools-main", true, later);

    expect(locked.layout[0].locked).toBe(true);
    expect(locked.pluginInstances[0].lastLayout?.locked).toBe(true);
  });

  it("移除后恢复保留锁定状态", () => {
    const added = addOrRestorePlugin(createEmptyAppState(now), "json-tools", now);
    const locked = setPluginLayoutLocked(added, "json-tools-main", true, later);
    const removed = removePluginFromWorkbench(locked, "json-tools-main", later);
    const restored = addOrRestorePlugin(removed, "json-tools", later);

    expect(restored.layout[0].locked).toBe(true);
    expect(restored.pluginInstances[0].lastLayout?.locked).toBe(true);
  });

  it("重置位置尺寸时保留锁定状态", () => {
    const added = addOrRestorePlugin(createEmptyAppState(now), "json-tools", now);
    const locked = setPluginLayoutLocked(added, "json-tools-main", true, later);
    const reset = resetLayout(locked, later);

    expect(reset.layout[0].locked).toBe(true);
    expect(reset.pluginInstances[0].lastLayout?.locked).toBe(true);
  });

  it("恢复插件时选择最近的不重叠位置而不是布局底部", () => {
    let state = createEmptyAppState(now);
    state = addOrRestorePlugin(state, "health-reminder", now);
    state = addOrRestorePlugin(state, "json-tools", now);
    state = addOrRestorePlugin(state, "qr-code-generator", now);

    expect(state.layout.find((item) => item.instanceId === "qr-code-generator-main")).toMatchObject({
      x: 4,
      y: 0,
    });
  });

  it("恢复插件时不会沿用越过 12 列边界的首选位置", () => {
    const visible = addOrRestorePlugin(
      addOrRestorePlugin(createEmptyAppState(now), "health-reminder", now),
      "qr-code-generator",
      now,
    );
    const hidden = removePluginFromWorkbench(visible, "qr-code-generator-main", later);
    const withOutOfBoundsPreference = {
      ...hidden,
      pluginInstances: hidden.pluginInstances.map((instance) =>
        instance.instanceId === "qr-code-generator-main" && instance.lastLayout
          ? { ...instance, lastLayout: { ...instance.lastLayout, x: 10, y: 0 } }
          : instance,
      ),
    };

    const restored = addOrRestorePlugin(withOutOfBoundsPreference, "qr-code-generator", later);
    const restoredLayout = restored.layout.find(
      (item) => item.instanceId === "qr-code-generator-main",
    );

    expect(restoredLayout).toMatchObject({ x: 8, y: 0, w: 4 });
    expect(restoredLayout!.x + restoredLayout!.w).toBeLessThanOrEqual(12);
  });

  it("恢复插件时用 manifest 默认尺寸替换超过 12 列的上次布局", () => {
    const visible = addOrRestorePlugin(
      addOrRestorePlugin(createEmptyAppState(now), "health-reminder", now),
      "qr-code-generator",
      now,
    );
    const locked = setPluginLayoutLocked(visible, "qr-code-generator-main", true, later);
    const hidden = removePluginFromWorkbench(locked, "qr-code-generator-main", later);
    const withTooWidePreference = {
      ...hidden,
      pluginInstances: hidden.pluginInstances.map((instance) =>
        instance.instanceId === "qr-code-generator-main" && instance.lastLayout
          ? { ...instance, lastLayout: { ...instance.lastLayout, x: 10, y: 0, w: 13 } }
          : instance,
      ),
    };

    const restored = addOrRestorePlugin(withTooWidePreference, "qr-code-generator", later);
    const restoredLayout = restored.layout.find(
      (item) => item.instanceId === "qr-code-generator-main",
    );

    expect(restoredLayout).toMatchObject({ x: 8, y: 0, w: 4, h: 4, locked: true });
    expect(restoredLayout!.w).toBeGreaterThan(0);
    expect(restoredLayout!.h).toBeGreaterThan(0);
    expect(restoredLayout!.x + restoredLayout!.w).toBeLessThanOrEqual(12);
  });

  it("已显示插件不会重复创建第二个实例", () => {
    const first = addOrRestorePlugin(createEmptyAppState(now), "json-tools", now);
    const second = addOrRestorePlugin(first, "json-tools", now);

    expect(second.pluginInstances).toHaveLength(1);
  });

  it("从工作台移除插件时保留配置和上次布局", () => {
    const added = addOrRestorePlugin(createEmptyAppState(now), "json-tools", now);
    const configured = {
      ...added,
      pluginInstances: added.pluginInstances.map((item) =>
        item.instanceId === "json-tools-main"
          ? {
              ...item,
              config: {
                format: {
                  indent: 2,
                },
              },
            }
          : item,
      ),
    };
    const moved = updateLayout(configured, [{ ...configured.layout[0], x: 4, y: 2 }], later);
    const removed = removePluginFromWorkbench(moved, "json-tools-main", later);

    expect(removed.pluginInstances[0].visibleOnWorkbench).toBe(false);
    expect(removed.pluginInstances[0].config).toEqual({
      format: {
        indent: 2,
      },
    });
    expect(removed.pluginInstances[0].lastLayout).toMatchObject({ x: 4, y: 2 });
    expect(removed.layout).toEqual([]);
  });

  it("恢复已移除插件时使用同一个实例", () => {
    const added = addOrRestorePlugin(createEmptyAppState(now), "json-tools", now);
    const configured = {
      ...added,
      pluginInstances: added.pluginInstances.map((item) =>
        item.instanceId === "json-tools-main"
          ? {
              ...item,
              config: {
                transform: "compress",
              },
            }
          : item,
      ),
    };
    const removed = removePluginFromWorkbench(configured, "json-tools-main", now);
    const restored = addOrRestorePlugin(removed, "json-tools", now);

    expect(restored.pluginInstances).toHaveLength(1);
    expect(restored.pluginInstances[0].instanceId).toBe("json-tools-main");
    expect(restored.pluginInstances[0].config).toEqual({
      transform: "compress",
    });
    expect(getPluginDrawerStatus(restored, "json-tools")).toBe("visible");
  });

  it("插件库状态区分未添加、已显示和已隐藏", () => {
    const emptyState = createEmptyAppState(now);
    const visibleState = addOrRestorePlugin(emptyState, "json-tools", now);
    const hiddenState = removePluginFromWorkbench(visibleState, "json-tools-main", later);

    expect(getPluginDrawerStatus(emptyState, "json-tools")).toBe("not-added");
    expect(getPluginDrawerStatus(visibleState, "json-tools")).toBe("visible");
    expect(getPluginDrawerStatus(hiddenState, "json-tools")).toBe("hidden");
  });

  it("重置布局时恢复可见插件默认布局并记录保存次数", () => {
    const state = addOrRestorePlugin(
      addOrRestorePlugin(createEmptyAppState(now), "json-tools", now),
      "qr-code-generator",
      now,
    );
    const moved = updateLayout(
      state,
      state.layout.map((item, index) => ({ ...item, x: index + 1, y: index + 2 })),
      later,
    );

    const reset = resetLayout(moved, later);

    expect(reset.layout).toEqual([
      expect.objectContaining({ instanceId: "json-tools-main", x: 0, y: 0, w: 4, h: 3 }),
      expect.objectContaining({
        instanceId: "qr-code-generator-main",
        x: 0,
        y: 3,
        w: 4,
        h: 4,
      }),
    ]);
    expect(reset.pluginInstances).toEqual([
      expect.objectContaining({
        instanceId: "json-tools-main",
        lastLayout: expect.objectContaining({ x: 0, y: 0, w: 4, h: 3 }),
      }),
      expect.objectContaining({
        instanceId: "qr-code-generator-main",
        lastLayout: expect.objectContaining({ x: 0, y: 3, w: 4, h: 4 }),
      }),
    ]);
    expect(reset.diagnostics.layoutSaves).toBe(2);
  });

  it("updateLayout 忽略未知实例和已隐藏实例的布局项", () => {
    const visibleState = addOrRestorePlugin(
      addOrRestorePlugin(createEmptyAppState(now), "json-tools", now),
      "qr-code-generator",
      now,
    );
    const hiddenState = removePluginFromWorkbench(visibleState, "qr-code-generator-main", later);
    const nextLayout = [
      { ...hiddenState.layout[0], x: 5, y: 6 },
      {
        instanceId: "unknown-main",
        locked: false,
        x: 9,
        y: 9,
        w: 4,
        h: 3,
        minW: 3,
        minH: 2,
        maxW: 8,
        maxH: 8,
      },
      {
        instanceId: "qr-code-generator-main",
        locked: false,
        x: 7,
        y: 7,
        w: 4,
        h: 4,
        minW: 3,
        minH: 3,
        maxW: 8,
        maxH: 8,
      },
    ];

    const updated = updateLayout(hiddenState, nextLayout, later);

    expect(updated.layout).toEqual([
      expect.objectContaining({ instanceId: "json-tools-main", x: 5, y: 6 }),
    ]);
    expect(updated.layout).toHaveLength(1);
    expect(updated.pluginInstances.find((item) => item.instanceId === "qr-code-generator-main")?.lastLayout)
      .toMatchObject({ instanceId: "qr-code-generator-main", x: 0, y: 3 });
  });

  it("updateLayout 在部分更新时保留其他可见实例布局", () => {
    const state = addOrRestorePlugin(
      addOrRestorePlugin(createEmptyAppState(now), "json-tools", now),
      "qr-code-generator",
      now,
    );
    const partialLayout = [{ ...state.layout[0], x: 8, y: 1 }];

    const updated = updateLayout(state, partialLayout, later);

    expect(updated.layout).toEqual([
      expect.objectContaining({ instanceId: "json-tools-main", x: 8, y: 1 }),
      expect.objectContaining({ instanceId: "qr-code-generator-main", x: 0, y: 3 }),
    ]);
    expect(updated.pluginInstances.find((item) => item.instanceId === "qr-code-generator-main")?.lastLayout)
      .toMatchObject({ instanceId: "qr-code-generator-main", x: 0, y: 3 });
  });

  it("updateLayout 返回状态不复用调用方传入的布局对象", () => {
    const state = addOrRestorePlugin(createEmptyAppState(now), "json-tools", now);
    const nextLayout = [{ ...state.layout[0], x: 3, y: 4 }];

    const updated = updateLayout(state, nextLayout, later);

    nextLayout[0].x = 99;
    nextLayout[0].y = 88;

    expect(updated.layout[0]).toMatchObject({ x: 3, y: 4 });
    expect(updated.pluginInstances[0].lastLayout).toMatchObject({ x: 3, y: 4 });
    expect(updated.layout[0]).not.toBe(nextLayout[0]);
    expect(updated.pluginInstances[0].lastLayout).not.toBe(nextLayout[0]);
  });
});
