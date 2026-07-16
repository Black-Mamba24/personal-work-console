import { describe, expect, it } from "vitest";
import { createEmptyAppState, decodeAppState } from "./index";

describe("createEmptyAppState", () => {
  it("创建单一主工作台和空插件实例", () => {
    const state = createEmptyAppState("2026-07-09T00:00:00.000Z");

    expect(state.workspace.id).toBe("main");
    expect(state.pluginInstances).toEqual([]);
    expect(state.layout).toEqual([]);
    expect(state.healthReminderRules).toEqual([]);
  });
});

describe("decodeAppState", () => {
  it("拒绝损坏的 JSON", () => {
    expect(() => decodeAppState("{bad")).toThrow("本地状态文件无法解析");
  });

  it("拒绝缺少核心数组的状态", () => {
    expect(() =>
      decodeAppState('{"workspace":{"id":"main"}}'),
    ).toThrow("本地状态文件结构无效");
  });

  it("拒绝名称不是个人工作台的状态", () => {
    const state = createEmptyAppState("2026-07-09T00:00:00.000Z");
    const raw = JSON.stringify({
      ...state,
      workspace: { ...state.workspace, name: "其他工作台" },
    });

    expect(() => decodeAppState(raw)).toThrow("本地状态文件结构无效");
  });

  it("拒绝当前运行时直接消费的非法嵌套字段", () => {
    const state = createEmptyAppState("2026-07-09T00:00:00.000Z");
    state.pluginInstances = [
      {
        instanceId: "health-reminder-main",
        pluginId: "health-reminder",
        title: "健康提醒",
        enabled: true,
        visibleOnWorkbench: true,
        config: {},
        lastLayout: {
          instanceId: "health-reminder-main",
          locked: false,
          x: 0,
          y: 0,
          w: 4,
          h: 3,
          minW: 3,
          minH: 2,
        },
        createdAt: "2026-07-09T00:00:00.000Z",
        updatedAt: "2026-07-09T00:00:00.000Z",
      },
    ];
    state.layout = [state.pluginInstances[0].lastLayout!];
    state.healthReminderRules = [
      {
        id: "rule-1",
        pluginInstanceId: "health-reminder-main",
        enabled: true,
        mode: "interval",
        title: "站起来",
        message: "喝水走动",
        intervalMinutes: 45,
        fixedTime: null,
        lastTriggeredAt: null,
        nextTriggerAt: "2026-07-09T00:45:00.000Z",
        createdAt: "2026-07-09T00:00:00.000Z",
        updatedAt: "2026-07-09T00:00:00.000Z",
      },
    ];

    const invalidStates = [
      { ...state, workspace: { ...state.workspace, name: 42 } },
      {
        ...state,
        pluginInstances: [{ ...state.pluginInstances[0], enabled: "yes" }],
      },
      {
        ...state,
        pluginInstances: [{ ...state.pluginInstances[0], config: [] }],
      },
      { ...state, layout: [{ ...state.layout[0], w: "4" }] },
      {
        ...state,
        healthReminderRules: [{ ...state.healthReminderRules[0], message: null }],
      },
    ];

    for (const invalidState of invalidStates) {
      expect(() => decodeAppState(JSON.stringify(invalidState))).toThrow(
        "本地状态文件结构无效",
      );
    }
  });

  it("缺少 locked 的旧布局和 lastLayout 会迁移为锁定", () => {
    const raw = JSON.stringify({
      workspace: {
        id: "main",
        name: "个人工作台",
        createdAt: "2026-07-09T00:00:00.000Z",
        updatedAt: "2026-07-09T00:00:00.000Z",
      },
      pluginInstances: [{
        instanceId: "json-tools-main",
        pluginId: "json-tools",
        title: "JSON 工具",
        enabled: true,
        visibleOnWorkbench: true,
        config: {},
        lastLayout: {
          instanceId: "json-tools-main",
          x: 0,
          y: 0,
          w: 4,
          h: 3,
          minW: 3,
          minH: 2,
          maxW: 8,
          maxH: 8,
        },
        createdAt: "2026-07-09T00:00:00.000Z",
        updatedAt: "2026-07-09T00:00:00.000Z",
      }],
      layout: [{
        instanceId: "json-tools-main",
        x: 0,
        y: 0,
        w: 4,
        h: 3,
        minW: 3,
        minH: 2,
        maxW: 8,
        maxH: 8,
      }],
      healthReminderRules: [],
      diagnostics: {},
    });

    const state = decodeAppState(raw);

    expect(state.layout[0].locked).toBe(true);
    expect(state.pluginInstances[0].lastLayout?.locked).toBe(true);
  });

  it("拒绝非布尔 locked", () => {
    const state = createEmptyAppState("2026-07-09T00:00:00.000Z");
    const raw = JSON.stringify({
      ...state,
      layout: [{
        instanceId: "json-tools-main",
        x: 0,
        y: 0,
        w: 4,
        h: 3,
        minW: 3,
        minH: 2,
        locked: "yes",
      }],
    });

    expect(() => decodeAppState(raw)).toThrow("本地状态文件结构无效");
  });

  it("为旧状态补齐缺失的诊断计数", () => {
    const state = createEmptyAppState("2026-07-09T00:00:00.000Z");
    const raw = JSON.stringify({
      ...state,
      diagnostics: { pluginInstancesAdded: 3 },
    });

    expect(decodeAppState(raw).diagnostics).toEqual({
      pluginInstancesAdded: 3,
      layoutSaves: 0,
      healthNotificationsSent: 0,
      jsonFormatOperations: 0,
      jsonCompressOperations: 0,
      qrGenerateOperations: 0,
      qrDecodeOperations: 0,
      notificationPermissionFailures: 0,
    });
  });

  it("读取旧状态时只同步 AI资讯布局边界", () => {
    const state = createEmptyAppState("2026-07-12T00:00:00.000Z");
    const aiLayout = {
      instanceId: "ai-news-main",
      locked: false,
      x: 0,
      y: 4,
      w: 8,
      h: 4,
      minW: 4,
      minH: 4,
      maxW: 8,
      maxH: 8,
    };
    const jsonLayout = {
      instanceId: "json-tools-main",
      locked: true,
      x: 8,
      y: 0,
      w: 4,
      h: 3,
      minW: 3,
      minH: 2,
      maxW: 8,
      maxH: 8,
    };
    state.pluginInstances = [
      {
        instanceId: "ai-news-main",
        pluginId: "ai-news",
        title: "AI资讯",
        enabled: true,
        visibleOnWorkbench: true,
        config: {},
        lastLayout: aiLayout,
        createdAt: "2026-07-12T00:00:00.000Z",
        updatedAt: "2026-07-12T00:00:00.000Z",
      },
      {
        instanceId: "json-tools-main",
        pluginId: "json-tools",
        title: "JSON 工具",
        enabled: true,
        visibleOnWorkbench: true,
        config: {},
        lastLayout: jsonLayout,
        createdAt: "2026-07-09T00:00:00.000Z",
        updatedAt: "2026-07-09T00:00:00.000Z",
      },
    ];
    state.layout = [aiLayout, jsonLayout];

    const decoded = decodeAppState(JSON.stringify(state));
    const expectedAiLayout = { ...aiLayout, minH: 3, maxW: 12 };

    expect(decoded.layout).toEqual([expectedAiLayout, jsonLayout]);
    expect(decoded.pluginInstances[0].lastLayout).toEqual(expectedAiLayout);
    expect(decoded.pluginInstances[1].lastLayout).toEqual(jsonLayout);
  });

  it("读取 GitHub趋势 插件时原样保留本地配置", () => {
    const state = createEmptyAppState("2026-07-15T00:00:00.000Z");
    state.pluginInstances = [{
      instanceId: "github-trending-main",
      pluginId: "github-trending",
      title: "GitHub趋势",
      enabled: true,
      visibleOnWorkbench: false,
      config: {
        apiKey: "test-deepseek-key",
        cache: {
          dateKey: "2026-07-15",
          weekly: [{
            fullName: "owner/repository",
            owner: "owner",
            repository: "repository",
            url: "https://github.com/owner/repository",
            periodStars: 123,
            summary: "中文简介",
          }],
          monthly: [],
        },
      },
      lastLayout: {
        instanceId: "github-trending-main",
        locked: true,
        x: 0,
        y: 0,
        w: 6,
        h: 5,
        minW: 4,
        minH: 3,
        maxW: 12,
        maxH: 8,
      },
      createdAt: "2026-07-15T00:00:00.000Z",
      updatedAt: "2026-07-15T00:00:00.000Z",
    }];

    const decoded = decodeAppState(JSON.stringify(state));

    expect(decoded.pluginInstances[0]).toEqual(state.pluginInstances[0]);
  });

  it("将非法诊断计数回退为零", () => {
    const state = createEmptyAppState("2026-07-09T00:00:00.000Z");
    const raw = JSON.stringify({
      ...state,
      diagnostics: {
        ...state.diagnostics,
        layoutSaves: -1,
        healthNotificationsSent: "invalid",
      },
    });

    expect(decodeAppState(raw).diagnostics).toMatchObject({
      layoutSaves: 0,
      healthNotificationsSent: 0,
    });
  });
});
