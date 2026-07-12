import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type KeyboardEvent as ReactKeyboardEvent,
  type Ref,
} from "react";
import GridLayout from "react-grid-layout";
import {
  Check,
  Compass,
  Grip,
  LayoutGrid,
  MoreHorizontal,
  PanelRightOpen,
  Settings,
} from "lucide-react";
import { getBuiltInPluginManifest, type LayoutItem, type PluginId, type PluginInstance } from "@pwc/plugin-contract";
import { createEmptyAppState, type AppState } from "@pwc/storage";
import {
  addOrRestorePlugin,
  getPluginDrawerStatus,
  removePluginFromWorkbench,
  resetLayout,
  updateLayout,
} from "@pwc/workbench-core";
import type { NotificationPermissionStatus, PlatformBridge } from "../app/platform";
import { AiNewsPlugin } from "../plugins/ai-news/AiNewsPlugin";
import { HealthReminderPlugin } from "../plugins/health/HealthReminderPlugin";
import {
  calculateNextTriggerAt,
  isReminderDue,
  rescheduleMissedRules,
} from "../plugins/health/reminderEngine";
import { JsonToolsPlugin } from "../plugins/json/JsonToolsPlugin";
import { QrCodePlugin } from "../plugins/qr/QrCodePlugin";
import { PluginDrawer } from "./PluginDrawer";
import { SettingsDialog } from "./SettingsDialog";

type WorkbenchPageProps = {
  platform: PlatformBridge;
};

type GridLayoutItem = {
  i: string;
  x: number;
  y: number;
  w: number;
  h: number;
  minW?: number;
  minH?: number;
  maxW?: number;
  maxH?: number;
};

type ResizeHandleAxis = "s" | "w" | "e" | "n" | "sw" | "nw" | "se" | "ne";

const GridLayoutComponent = GridLayout as unknown as ComponentType<Record<string, unknown>>;
const CHECK_INTERVAL_MS = 30_000;
const dragCancelSelector =
  ".plugin-card__menu-wrap, .plugin-card__body, input, textarea, select, option, [role='menu'], [role='menuitem']";
const toolbarStyle = { position: "sticky", top: "24px", zIndex: 8 } as const;
const quickEntryToggleStyle = { left: "112px", bottom: "0" } as const;
const quickEntryActionStyles = {
  settings: { left: "112px", bottom: "56px" },
  edit: { left: "64px", bottom: "0" },
  drawer: { left: "160px", bottom: "0" },
} as const;

function createFallbackLayout(instance: PluginInstance): LayoutItem {
  const manifest = getBuiltInPluginManifest(instance.pluginId);

  return {
    instanceId: instance.instanceId,
    x: 0,
    y: 0,
    w: manifest.layout.defaultW,
    h: manifest.layout.defaultH,
    minW: manifest.layout.minW,
    minH: manifest.layout.minH,
    maxW: manifest.layout.maxW,
    maxH: manifest.layout.maxH,
  };
}

function toGridLayout(layout: LayoutItem[]): GridLayoutItem[] {
  return layout.map((item) => ({
    i: item.instanceId,
    x: item.x,
    y: item.y,
    w: item.w,
    h: item.h,
    minW: item.minW,
    minH: item.minH,
    maxW: item.maxW,
    maxH: item.maxH,
  }));
}

function fromGridLayout(layout: readonly GridLayoutItem[]): LayoutItem[] {
  return layout.map(({ i, ...item }) => ({
    ...item,
    instanceId: i,
    minW: item.minW ?? 1,
    minH: item.minH ?? 1,
  }));
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }

  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    target.isContentEditable
  );
}

function createPluginSummary(pluginId: PluginId) {
  if (pluginId === "ai-news") {
    return {
      lines: ["每日精选与热点追踪", "AIHot 公开资讯"],
      accent: "ai-news",
      primary: "刷新",
      rows: ["每日资讯", "热点资讯"],
    };
  }

  if (pluginId === "json-tools") {
    return {
      lines: ["格式化、压缩与复制输出", "输入区与输出区占位"],
      accent: "json",
      primary: "格式化",
      rows: ["输入区", "输出区"],
    };
  }

  return {
    lines: ["实时生成与本地解码", "复制文本与本地图片处理"],
    accent: "qr",
    primary: "生成",
    rows: ["输入内容", "二维码预览"],
  };
}

function formatHealthSummaryTime(nextTriggerAt: string | null): string {
  if (!nextTriggerAt) {
    return "暂无提醒";
  }

  const date = new Date(nextTriggerAt);
  if (Number.isNaN(date.getTime())) {
    return "暂无提醒";
  }

  return new Intl.DateTimeFormat("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

function createHealthPluginSummary(state: AppState, instanceId: string) {
  const rules = state.healthReminderRules.filter((rule) => rule.pluginInstanceId === instanceId);
  const enabledRules = rules.filter((rule) => rule.enabled);
  const nextRule =
    enabledRules
      .filter((rule) => rule.nextTriggerAt)
      .sort((left, right) => {
        return new Date(left.nextTriggerAt ?? 0).getTime() - new Date(right.nextTriggerAt ?? 0).getTime();
      })[0] ?? null;

  if (!nextRule) {
    return {
      title: enabledRules.length > 0 ? "等待下一次计算" : "还没有启用提醒",
      subtitle: `${enabledRules.length} 条已启用`,
    };
  }

  return {
    title: `下一次 ${formatHealthSummaryTime(nextRule.nextTriggerAt)} · ${nextRule.title}`,
    subtitle: `${enabledRules.length} 条已启用`,
  };
}

export function WorkbenchPage({ platform }: WorkbenchPageProps) {
  const [appState, setAppState] = useState<AppState | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [editingLayout, setEditingLayout] = useState(false);
  const [quickActionsOpen, setQuickActionsOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [persistenceError, setPersistenceError] = useState<string | null>(null);
  const [dataFilePath, setDataFilePath] = useState<string | null>(null);
  const [notificationPermissionStatus, setNotificationPermissionStatus] =
    useState<NotificationPermissionStatus | null>(null);
  const [gridWidth, setGridWidth] = useState(0);
  const [openMenuInstanceId, setOpenMenuInstanceId] = useState<string | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const workbenchRef = useRef<HTMLElement | null>(null);
  const drawerTriggerRef = useRef<HTMLButtonElement | null>(null);
  const settingsTriggerRef = useRef<HTMLButtonElement | null>(null);
  const drawerOpenerRef = useRef<HTMLElement | null>(null);
  const settingsOpenerRef = useRef<HTMLElement | null>(null);
  const pendingFocusRef = useRef<{ opener: HTMLElement | null; fallback: HTMLElement | null } | null>(null);
  const focusFrameRef = useRef<number | null>(null);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const appStateRef = useRef<AppState | null>(null);
  const lastHealthCheckAtRef = useRef<number | null>(null);
  const ready = appState !== null;
  const modalOpen = drawerOpen || settingsOpen;

  useEffect(() => {
    let disposed = false;
    setLoadError(null);

    void (async () => {
      try {
        const savedState = await platform.loadAppState();
        if (!disposed) {
          const now = new Date();
          const baseState = savedState ?? createEmptyAppState(now.toISOString());
          const reconciled = rescheduleMissedRules(baseState.healthReminderRules, now);
          const initialState = reconciled.changed
            ? {
                ...baseState,
                workspace: { ...baseState.workspace, updatedAt: now.toISOString() },
                healthReminderRules: reconciled.rules,
              }
            : baseState;

          lastHealthCheckAtRef.current = now.getTime();
          if (reconciled.changed) {
            persistState(initialState);
          } else {
            setAppState(initialState);
            appStateRef.current = initialState;
          }
        }
      } catch {
        if (!disposed) {
          setLoadError("无法读取本地工作台数据。原文件未被覆盖，请修复后重试。");
        }
      }
    })();

    return () => {
      disposed = true;
    };
  }, [loadAttempt, platform]);

  useEffect(() => {
    appStateRef.current = appState;
  }, [appState]);

  useEffect(() => {
    const workbenchElement = workbenchRef.current;
    if (!workbenchElement) {
      return;
    }

    function syncGridWidth(nextWidth?: number) {
      const measuredWidth = Math.round(nextWidth ?? workbenchRef.current?.clientWidth ?? 0);
      if (measuredWidth <= 0) {
        return;
      }

      setGridWidth((current) => (current === measuredWidth ? current : measuredWidth));
    }

    syncGridWidth();

    if (typeof ResizeObserver !== "undefined") {
      const resizeObserver = new ResizeObserver((entries) => {
        const nextWidth = entries[0]?.contentRect.width;
        syncGridWidth(nextWidth);
      });

      resizeObserver.observe(workbenchElement);

      return () => {
        resizeObserver.disconnect();
      };
    }

    function handleResize() {
      syncGridWidth();
    }

    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
    };
  }, []);

  useEffect(() => {
    const contentElement = contentRef.current;
    if (!contentElement) {
      return;
    }

    if (modalOpen) {
      contentElement.setAttribute("inert", "");
      return;
    }

    contentElement.removeAttribute("inert");
  }, [modalOpen]);

  useEffect(() => {
    let disposed = false;
    let running = false;

    async function checkHealthReminders() {
      if (disposed || running) {
        return;
      }

      const currentState = appStateRef.current;
      if (!currentState) {
        return;
      }

      const now = new Date();
      const previousCheckAt = lastHealthCheckAtRef.current;
      const resumedAfterGap =
        previousCheckAt !== null && now.getTime() - previousCheckAt > CHECK_INTERVAL_MS * 2;
      lastHealthCheckAtRef.current = now.getTime();

      if (resumedAfterGap) {
        const reconciled = rescheduleMissedRules(currentState.healthReminderRules, now);
        if (reconciled.changed) {
          persistState({
            ...currentState,
            workspace: { ...currentState.workspace, updatedAt: now.toISOString() },
            healthReminderRules: reconciled.rules,
          });
        }
        return;
      }

      const dueRules = currentState.healthReminderRules.filter((rule) => isReminderDue(rule, now));

      if (dueRules.length === 0) {
        return;
      }

      running = true;

      try {
        const nowIso = now.toISOString();
        let healthNotificationsSent = 0;
        let notificationPermissionFailures = 0;

        for (const rule of dueRules) {
          try {
            await platform.sendDesktopNotification({ title: rule.title, body: rule.message });
            healthNotificationsSent += 1;
          } catch {
            notificationPermissionFailures += 1;
          }
        }

        if (disposed) {
          return;
        }

        const latestState = appStateRef.current;
        if (!latestState) {
          return;
        }

        const dueRuleIds = new Set(dueRules.map((rule) => rule.id));
        const nextState: AppState = {
          ...latestState,
          workspace: {
            ...latestState.workspace,
            updatedAt: nowIso,
          },
          healthReminderRules: latestState.healthReminderRules.map((rule) => {
            if (!dueRuleIds.has(rule.id) || !isReminderDue(rule, now)) {
              return rule;
            }

            const nextRule = {
              ...rule,
              lastTriggeredAt: nowIso,
              nextTriggerAt: calculateNextTriggerAt(rule, now),
              updatedAt: nowIso,
            };

            return nextRule;
          }),
          diagnostics: {
            ...latestState.diagnostics,
            healthNotificationsSent:
              latestState.diagnostics.healthNotificationsSent + healthNotificationsSent,
            notificationPermissionFailures:
              latestState.diagnostics.notificationPermissionFailures + notificationPermissionFailures,
          },
        };

        appStateRef.current = nextState;
        void persistState(nextState);
      } finally {
        running = false;
      }
    }

    const timer = window.setInterval(() => {
      void checkHealthReminders();
    }, CHECK_INTERVAL_MS);

    return () => {
      disposed = true;
      window.clearInterval(timer);
    };
  }, [platform]);

  useEffect(() => {
    const contentElement = contentRef.current;
    const pendingFocus = pendingFocusRef.current;
    if (modalOpen || !contentElement || !pendingFocus || contentElement.hasAttribute("inert")) {
      return;
    }

    focusFrameRef.current = window.requestAnimationFrame(() => {
      focusFrameRef.current = null;
      focusTrigger(pendingFocus.opener, pendingFocus.fallback);
      pendingFocusRef.current = null;
    });

    return () => {
      if (focusFrameRef.current !== null) {
        window.cancelAnimationFrame(focusFrameRef.current);
        focusFrameRef.current = null;
      }
    };
  }, [modalOpen]);

  useEffect(() => {
    if (!toastMessage) {
      return undefined;
    }

    const timer = window.setTimeout(() => {
      setToastMessage(null);
    }, 2200);

    return () => {
      window.clearTimeout(timer);
    };
  }, [toastMessage]);

  useEffect(() => {
    if (!settingsOpen) {
      return;
    }

    void (async () => {
      const [path, permission] = await Promise.all([
        platform.getDataFilePath(),
        platform.getNotificationPermissionStatus(),
      ]);

      setDataFilePath(path);
      setNotificationPermissionStatus(permission);
    })();
  }, [platform, settingsOpen]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (isTypingTarget(event.target)) {
        return;
      }

      if (event.key === "Escape") {
        if (drawerOpen) {
          event.preventDefault();
          closeDrawer();
          return;
        }

        if (settingsOpen) {
          event.preventDefault();
          closeSettings();
          return;
        }

        if (openMenuInstanceId) {
          event.preventDefault();
          setOpenMenuInstanceId(null);
          return;
        }

        if (quickActionsOpen) {
          event.preventDefault();
          setQuickActionsOpen(false);
        }
      }

      if (modalOpen) {
        return;
      }

      if (event.metaKey && event.shiftKey && event.key.toLowerCase() === "l") {
        if (!ready) {
          return;
        }

        event.preventDefault();
        openDrawer(drawerTriggerRef.current);
      }

      if (event.metaKey && event.shiftKey && event.code === "Space") {
        if (!ready) {
          return;
        }

        event.preventDefault();
        setQuickActionsOpen((current) => !current);
      }

      if (event.metaKey && !event.shiftKey && event.key.toLowerCase() === "e") {
        if (!ready) {
          return;
        }

        event.preventDefault();
        setEditingLayout((current) => !current);
      }

      if (event.metaKey && event.key === ",") {
        if (!ready) {
          return;
        }

        event.preventDefault();
        openSettings(settingsTriggerRef.current);
      }

      if (event.metaKey && (event.key === "1" || event.code === "Digit1")) {
        if (!ready) {
          return;
        }

        event.preventDefault();
        focusWorkbench();
      }
    }

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [modalOpen, openMenuInstanceId, quickActionsOpen, ready]);

  const statuses = useMemo(() => {
    if (!appState) {
      return {
        "health-reminder": "not-added",
        "json-tools": "not-added",
        "qr-code-generator": "not-added",
        "ai-news": "not-added",
      } satisfies Record<PluginId, "not-added" | "visible" | "hidden">;
    }

    return {
      "health-reminder": getPluginDrawerStatus(appState, "health-reminder"),
      "json-tools": getPluginDrawerStatus(appState, "json-tools"),
      "qr-code-generator": getPluginDrawerStatus(appState, "qr-code-generator"),
      "ai-news": getPluginDrawerStatus(appState, "ai-news"),
    } satisfies Record<PluginId, "not-added" | "visible" | "hidden">;
  }, [appState]);

  const visiblePlugins = useMemo(() => {
    if (!appState) {
      return [];
    }

    const layoutByInstanceId = new Map(appState.layout.map((item) => [item.instanceId, item] as const));

    return appState.pluginInstances
      .filter((item) => item.visibleOnWorkbench)
      .map((item) => ({
        instance: item,
        layout: layoutByInstanceId.get(item.instanceId) ?? item.lastLayout ?? createFallbackLayout(item),
      }));
  }, [appState]);

  function enqueueStateSave(nextState: AppState, feedback?: string): Promise<void> {
    const saveTask = saveQueueRef.current
      .catch(() => undefined)
      .then(async () => {
        try {
          await platform.saveAppState(nextState);
          setPersistenceError(null);
          if (feedback) {
            setToastMessage(feedback);
          }
        } catch (error) {
          setPersistenceError("更改尚未保存，请检查本地数据路径后重试。");
          throw error;
        }
      });

    saveQueueRef.current = saveTask.catch(() => undefined);
    return saveTask;
  }

  function persistState(nextState: AppState, feedback?: string) {
    setAppState(nextState);
    appStateRef.current = nextState;
    void enqueueStateSave(nextState, feedback).catch(() => undefined);
  }

  function retryPersistState() {
    const currentState = appStateRef.current;
    if (currentState) {
      void enqueueStateSave(currentState, "已保存").catch(() => undefined);
    }
  }

  function withState(updater: (state: AppState) => AppState, feedback?: string) {
    if (!appState) {
      return;
    }

    const nextState = updater(appState);
    if (nextState === appState) {
      return;
    }

    void persistState(nextState, feedback);
  }

  function closeDrawer() {
    setDrawerOpen(false);
    queueFocusTrigger(drawerOpenerRef.current, drawerTriggerRef.current);
  }

  function closeSettings() {
    setSettingsOpen(false);
    queueFocusTrigger(settingsOpenerRef.current, settingsTriggerRef.current);
  }

  function openDrawer(opener?: HTMLElement | null, keepQuickEntryOpen = false) {
    if (!ready) {
      return;
    }

    clearPendingFocus();
    setOpenMenuInstanceId(null);
    drawerOpenerRef.current = opener ?? drawerTriggerRef.current;
    setSettingsOpen(false);
    setDrawerOpen(true);
    if (!keepQuickEntryOpen) {
      setQuickActionsOpen(false);
    }
  }

  function openSettings(opener?: HTMLElement | null, keepQuickEntryOpen = false) {
    if (!ready) {
      return;
    }

    clearPendingFocus();
    setOpenMenuInstanceId(null);
    settingsOpenerRef.current = opener ?? settingsTriggerRef.current;
    setDrawerOpen(false);
    setSettingsOpen(true);
    if (!keepQuickEntryOpen) {
      setQuickActionsOpen(false);
    }
  }

  function toggleEditing() {
    if (!ready) {
      return;
    }

    setEditingLayout((current) => !current);
    setQuickActionsOpen(false);
  }

  function handleAddPlugin(pluginId: PluginId) {
    withState((state) => addOrRestorePlugin(state, pluginId, new Date().toISOString()));
  }

  function handleRestorePlugin(pluginId: PluginId) {
    withState(
      (state) => addOrRestorePlugin(state, pluginId, new Date().toISOString()),
      "已恢复插件",
    );
  }

  function handleRemovePlugin(instanceId: string) {
    setOpenMenuInstanceId(null);
    withState((state) => removePluginFromWorkbench(state, instanceId, new Date().toISOString()));
  }

  function handleResetLayout() {
    withState((state) => resetLayout(state, new Date().toISOString()), "已保存布局");
  }

  function handleCommitLayout(nextGridLayout: readonly GridLayoutItem[]) {
    if (!editingLayout) {
      return;
    }

    withState(
      (state) => updateLayout(state, fromGridLayout(nextGridLayout), new Date().toISOString()),
      "已保存布局",
    );
  }

  function handleHealthReminderRulesChange(instanceId: string, rules: AppState["healthReminderRules"]) {
    withState((state) => {
      const nowIso = new Date().toISOString();

      return {
        ...state,
        workspace: {
          ...state.workspace,
          updatedAt: nowIso,
        },
        healthReminderRules: [
          ...state.healthReminderRules.filter((rule) => rule.pluginInstanceId !== instanceId),
          ...rules.map((rule) => ({
            ...rule,
            pluginInstanceId: instanceId,
            updatedAt: rule.updatedAt || nowIso,
          })),
        ],
      };
    }, "已保存提醒");
  }

  function incrementDiagnosticCounter(counter: keyof AppState["diagnostics"]) {
    const currentState = appStateRef.current;
    if (!currentState) {
      return;
    }

    const nowIso = new Date().toISOString();
    const nextState: AppState = {
      ...currentState,
      workspace: {
        ...currentState.workspace,
        updatedAt: nowIso,
      },
      diagnostics: {
        ...currentState.diagnostics,
        [counter]: currentState.diagnostics[counter] + 1,
      } as AppState["diagnostics"],
    };

    void persistState(nextState);
  }

  function handleCardKeyDown(event: ReactKeyboardEvent<HTMLElement>) {
    if (event.key !== "Enter" || event.target !== event.currentTarget) {
      return;
    }

    const currentTarget = event.currentTarget;
    const primaryAction = currentTarget.querySelector<HTMLElement>("[data-card-primary-action='true']");
    if (!primaryAction) {
      return;
    }

    event.preventDefault();
    primaryAction.focus();
  }

  function focusWorkbench() {
    const workbenchElement = workbenchRef.current;
    if (!workbenchElement) {
      return;
    }

    const firstCard = workbenchElement.querySelector<HTMLElement>("[data-workbench-card='true']");
    if (firstCard) {
      firstCard.focus();
      if (document.activeElement === firstCard) {
        return;
      }
    }

    workbenchElement.focus();
  }

  function focusTrigger(opener: HTMLElement | null, fallback: HTMLElement | null) {
    const focusTarget = opener?.isConnected ? opener : fallback;
    focusTarget?.focus();
  }

  function queueFocusTrigger(opener: HTMLElement | null, fallback: HTMLElement | null) {
    pendingFocusRef.current = { opener, fallback };
  }

  function clearPendingFocus() {
    pendingFocusRef.current = null;
    if (focusFrameRef.current !== null) {
      window.cancelAnimationFrame(focusFrameRef.current);
      focusFrameRef.current = null;
    }
  }

  return (
    <main className="app-shell">
      <div ref={contentRef}>
        <header className="toolbar" style={toolbarStyle}>
          <div className="toolbar__brand">
            <h1>Personal Work Console</h1>
            <p>本地工作台 · macOS</p>
          </div>

          <div className="toolbar__actions">
            <button
              aria-label="打开插件库"
              className="secondary-button"
              disabled={!ready}
              onClick={(event) => openDrawer(event.currentTarget)}
              ref={drawerTriggerRef}
              title="插件库"
              type="button"
            >
              <PanelRightOpen aria-hidden="true" size={16} />
              <span>插件库</span>
            </button>
            <button
              aria-label={editingLayout ? "退出布局编辑" : "进入布局编辑"}
              aria-pressed={editingLayout}
              className={editingLayout ? "primary-button" : "secondary-button"}
              disabled={!ready}
              onClick={toggleEditing}
              title={editingLayout ? "完成" : "编辑布局"}
              type="button"
            >
              {editingLayout ? <Check aria-hidden="true" size={16} /> : <LayoutGrid aria-hidden="true" size={16} />}
              <span>{editingLayout ? "完成" : "编辑布局"}</span>
            </button>
            {editingLayout ? (
              <button className="secondary-button" onClick={handleResetLayout} type="button">
                重置布局
              </button>
            ) : null}
            <button
              aria-label="打开设置"
              className="secondary-button"
              disabled={!ready}
              onClick={(event) => openSettings(event.currentTarget)}
              ref={settingsTriggerRef}
              title="设置"
              type="button"
            >
              <Settings aria-hidden="true" size={16} />
              <span>设置</span>
            </button>
          </div>
        </header>

        {persistenceError ? (
          <div className="persistence-error" role="alert">
            <span>{persistenceError}</span>
            <button className="secondary-button" onClick={retryPersistState} type="button">
              重试保存
            </button>
          </div>
        ) : null}

        <section aria-label="工作台" className="workbench" ref={workbenchRef} tabIndex={-1}>
          {appState === null ? (
            <div className="workbench-empty">
              {loadError ? (
                <>
                  <p role="alert">{loadError}</p>
                  <button
                    className="secondary-button"
                    onClick={() => setLoadAttempt((value) => value + 1)}
                    type="button"
                  >
                    重试加载
                  </button>
                </>
              ) : (
                <p>工作台加载中</p>
              )}
            </div>
          ) : visiblePlugins.length === 0 ? (
            <div className="workbench-empty">
              <h2>还没有工具在工作台上</h2>
              <p>从插件库添加健康提醒、JSON 工具、二维码生成器或 AI资讯。</p>
              <button className="primary-button" onClick={(event) => openDrawer(event.currentTarget)} type="button">
                打开插件库
              </button>
            </div>
          ) : (
            <GridLayoutComponent
              className={`workbench-grid ${editingLayout ? "workbench-grid--editing" : ""}`}
              cols={12}
              containerPadding={[0, 0]}
              draggableCancel={dragCancelSelector}
              draggableHandle=".plugin-card__drag-handle"
              isDraggable={editingLayout}
              isResizable={editingLayout}
              layout={toGridLayout(visiblePlugins.map((item) => item.layout))}
              margin={[16, 16]}
              onDragStop={handleCommitLayout}
              onResizeStop={handleCommitLayout}
              resizeHandle={(axis: ResizeHandleAxis, ref: Ref<HTMLElement>) => (
                <div
                  aria-hidden="true"
                  className={`react-resizable-handle react-resizable-handle-${axis} resize-handle`}
                  ref={ref as Ref<HTMLDivElement>}
                >
                  <span />
                </div>
              )}
              rowHeight={96}
              width={gridWidth}
            >
              {visiblePlugins.map(({ instance }) => {
                const standardSummary = createPluginSummary(instance.pluginId);
                const healthSummary =
                  instance.pluginId === "health-reminder" && appState
                    ? createHealthPluginSummary(appState, instance.instanceId)
                    : null;

                return (
                  <article
                    aria-label={`${instance.title}卡片`}
                    className={`plugin-card plugin-card--${
                      instance.pluginId === "health-reminder" ? "health" : standardSummary.accent
                    }`}
                    data-workbench-card="true"
                    key={instance.instanceId}
                    onKeyDown={handleCardKeyDown}
                    tabIndex={0}
                  >
                  <div className="plugin-card__header">
                    <div className="plugin-card__title">
                      {editingLayout ? (
                        <button
                          aria-label={`拖动 ${instance.title}`}
                          className="plugin-card__drag-handle"
                          title={`拖动 ${instance.title}`}
                          type="button"
                        >
                          <Grip aria-hidden="true" size={14} />
                        </button>
                      ) : null}
                      <div>
                        <h2>{instance.title}</h2>
                        <p>
                          {instance.pluginId === "health-reminder"
                            ? healthSummary?.title ?? "还没有启用提醒"
                            : standardSummary.lines[0]}
                        </p>
                      </div>
                    </div>
                    <div className="plugin-card__menu-wrap">
                      <button
                        aria-expanded={openMenuInstanceId === instance.instanceId}
                        aria-label={`打开 ${instance.title} 菜单`}
                        className="icon-button"
                        onClick={() =>
                          setOpenMenuInstanceId((current) =>
                            current === instance.instanceId ? null : instance.instanceId,
                          )
                        }
                        title={`${instance.title} 菜单`}
                        type="button"
                      >
                        <MoreHorizontal aria-hidden="true" size={16} />
                      </button>
                      {openMenuInstanceId === instance.instanceId ? (
                        <div
                          aria-label={`${instance.title}菜单`}
                          className="plugin-card__menu"
                          role="menu"
                        >
                          <button
                            className="plugin-card__menu-item"
                            onClick={() => handleRemovePlugin(instance.instanceId)}
                            role="menuitem"
                            type="button"
                          >
                            从工作台移除
                          </button>
                          <button
                            className="plugin-card__menu-item"
                            disabled
                            role="menuitem"
                            type="button"
                          >
                            插件配置
                          </button>
                        </div>
                      ) : null}
                    </div>
                  </div>

                  {instance.pluginId === "health-reminder" && appState ? (
                    <div className="plugin-card__body plugin-card__body--health">
                      <HealthReminderPlugin
                        onRulesChange={(rules) =>
                          handleHealthReminderRulesChange(instance.instanceId, rules)
                        }
                        platform={platform}
                        rules={appState.healthReminderRules.filter(
                          (rule) => rule.pluginInstanceId === instance.instanceId,
                        )}
                      />
                    </div>
                  ) : instance.pluginId === "json-tools" ? (
                    <div className="plugin-card__body plugin-card__body--json">
                      <JsonToolsPlugin
                        onCompressSuccess={() => incrementDiagnosticCounter("jsonCompressOperations")}
                        onFormatSuccess={() => incrementDiagnosticCounter("jsonFormatOperations")}
                        platform={platform}
                      />
                    </div>
                  ) : instance.pluginId === "qr-code-generator" ? (
                    <div className="plugin-card__body plugin-card__body--qr">
                      <QrCodePlugin
                        onDecodeSuccess={() => incrementDiagnosticCounter("qrDecodeOperations")}
                        onGenerateSuccess={() => incrementDiagnosticCounter("qrGenerateOperations")}
                        platform={platform}
                      />
                    </div>
                  ) : instance.pluginId === "ai-news" ? (
                    <div className="plugin-card__body plugin-card__body--ai-news">
                      <AiNewsPlugin />
                    </div>
                  ) : (
                    <div className="plugin-card__body">
                      <div className="plugin-card__actions">
                        <button className="ghost-button" data-card-primary-action="true" type="button">
                          {standardSummary.primary}
                        </button>
                      </div>
                      <p className="plugin-card__hint">{standardSummary.lines[1]}</p>
                      <div className="plugin-card__placeholder">
                        {standardSummary.rows.map((row: string) => (
                          <div className="plugin-card__slot" key={row}>
                            {row}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  </article>
                );
              })}
            </GridLayoutComponent>
          )}
        </section>

        <div className={`quick-entry ${quickActionsOpen ? "quick-entry--open" : ""}`}>
          <div aria-hidden={!quickActionsOpen} className="quick-entry__actions">
            <button
              aria-label="打开设置"
              className="quick-entry__action quick-entry__action--settings"
              onClick={(event) => openSettings(event.currentTarget, true)}
              style={quickEntryActionStyles.settings}
              tabIndex={quickActionsOpen ? 0 : -1}
              title="设置"
              type="button"
            >
              <Settings aria-hidden="true" size={16} />
            </button>
            <button
              aria-label={editingLayout ? "退出布局编辑" : "进入布局编辑"}
              className="quick-entry__action quick-entry__action--edit"
              onClick={toggleEditing}
              style={quickEntryActionStyles.edit}
              tabIndex={quickActionsOpen ? 0 : -1}
              title={editingLayout ? "完成" : "编辑布局"}
              type="button"
            >
              {editingLayout ? <Check aria-hidden="true" size={16} /> : <LayoutGrid aria-hidden="true" size={16} />}
            </button>
            <button
              aria-label="打开插件库"
              className="quick-entry__action quick-entry__action--drawer"
              onClick={(event) => openDrawer(event.currentTarget, true)}
              style={quickEntryActionStyles.drawer}
              tabIndex={quickActionsOpen ? 0 : -1}
              title="插件库"
              type="button"
            >
              <PanelRightOpen aria-hidden="true" size={16} />
            </button>
          </div>
          <button
            aria-expanded={quickActionsOpen}
            aria-label="打开快速入口"
            className="quick-entry__toggle"
            disabled={!ready}
            onClick={() => setQuickActionsOpen((current) => !current)}
            style={quickEntryToggleStyle}
            title="快速入口"
            type="button"
          >
            <Compass aria-hidden="true" size={18} />
          </button>
        </div>
      </div>

      <PluginDrawer
        onAdd={handleAddPlugin}
        onClose={closeDrawer}
        onRestore={handleRestorePlugin}
        open={drawerOpen}
        statuses={statuses}
      />

      <SettingsDialog
        dataFilePath={dataFilePath}
        notificationPermissionStatus={notificationPermissionStatus}
        onClose={closeSettings}
        onResetLayout={handleResetLayout}
        open={settingsOpen}
      />

      {toastMessage ? (
        <div aria-live="polite" className="toast" role="status">
          {toastMessage}
        </div>
      ) : null}
    </main>
  );
}
