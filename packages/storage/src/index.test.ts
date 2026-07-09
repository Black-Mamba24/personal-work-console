import { describe, expect, it } from "vitest";
import { createEmptyAppState, MemoryStorageAdapter } from "./index";

describe("createEmptyAppState", () => {
  it("创建单一主工作台和空插件实例", () => {
    const state = createEmptyAppState("2026-07-09T00:00:00.000Z");

    expect(state.workspace.id).toBe("main");
    expect(state.pluginInstances).toEqual([]);
    expect(state.layout).toEqual([]);
    expect(state.healthReminderRules).toEqual([]);
  });
});

describe("MemoryStorageAdapter", () => {
  it("保存和读取应用状态", async () => {
    const adapter = new MemoryStorageAdapter();
    const state = createEmptyAppState("2026-07-09T00:00:00.000Z");

    await adapter.save(state);

    await expect(adapter.load()).resolves.toEqual(state);
  });
});
