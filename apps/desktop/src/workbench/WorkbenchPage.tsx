import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type Ref,
} from "react";
import GridLayout from "react-grid-layout/legacy";
import { Lock, MoreHorizontal, PanelRightOpen, Settings, Trash2, Unlock } from "lucide-react";
import { getBuiltInPluginManifest, type LayoutItem, type PluginId, type PluginInstance } from "@pwc/plugin-contract";
import { createEmptyAppState, type AppState } from "@pwc/storage";
import {
  addOrRestorePlugin,
  getPluginDrawerStatus,
  removePluginFromWorkbench,
  setPluginLayoutLocked,
  updateLayout,
} from "@pwc/workbench-core";
import { AiNewsPlugin } from "../plugins/ai-news/AiNewsPlugin";
import { GitHubTrendingPlugin } from "../plugins/github-trending/GitHubTrendingPlugin";
import type { GithubTrendingConfig } from "../plugins/github-trending/githubTrendingClient";
import type {
  HealthReminderForegroundAlert,
  HealthReminderRuntimeSnapshot,
  PlatformBridge,
} from "../app/platform";
import { HealthReminderPlugin } from "../plugins/health/HealthReminderPlugin";
import {
  rescheduleMissedRules,
} from "../plugins/health/reminderEngine";
import { JsonToolsPlugin } from "../plugins/json/JsonToolsPlugin";
import { QrCodePlugin } from "../plugins/qr/QrCodePlugin";
import { PluginDrawer } from "./PluginDrawer";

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
  static?: boolean;
};

type ResizeHandleAxis = "s" | "w" | "e" | "n" | "sw" | "nw" | "se" | "ne";

const GridLayoutComponent = GridLayout as unknown as ComponentType<Record<string, unknown>>;
const HEALTH_RUNTIME_POLL_MS = 1_000;
const HEALTH_PLUGIN_SUBTITLE = "支持定时、间隔提醒";
const toolbarStyle = { position: "sticky", top: 0, zIndex: 8 } as const;

function createFallbackLayout(instance: PluginInstance): LayoutItem {
  const manifest = getBuiltInPluginManifest(instance.pluginId);

  return {
    instanceId: instance.instanceId,
    locked: true,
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
  return layout.map(({ instanceId, locked, ...item }) => ({
    i: instanceId,
    ...item,
    static: locked,
  }));
}

function fromGridLayout(layout: readonly GridLayoutItem[]): LayoutItem[] {
  return layout.map(({ i, static: locked = false, ...item }) => ({
    ...item,
    instanceId: i,
    locked,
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

  if (pluginId === "github-trending") {
    return {
      lines: ["GitHub 周榜与月榜", "DeepSeek 中文简介"],
      accent: "github-trending",
      primary: "",
      rows: [],
    };
  }

  if (pluginId === "json-tools") {
    return {
      lines: ["格式化、压缩并自动复制", "输入区与输出区占位"],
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

export function WorkbenchPage({ platform }: WorkbenchPageProps) {
  const [appState, setAppState] = useState<AppState | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [persistenceError, setPersistenceError] = useState<string | null>(null);
  const [healthNotificationError, setHealthNotificationError] = useState<string | null>(null);
  const [healthForegroundAlert, setHealthForegroundAlert] =
    useState<HealthReminderForegroundAlert | null>(null);
  const [gridWidth, setGridWidth] = useState(0);
  const [lockFeedbackInstanceId, setLockFeedbackInstanceId] = useState<string | null>(null);
  const [openPluginMenuInstanceId, setOpenPluginMenuInstanceId] = useState<string | null>(null);
  const [githubTrendingSettingsInstanceId, setGithubTrendingSettingsInstanceId] =
    useState<string | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const workbenchRef = useRef<HTMLElement | null>(null);
  const drawerTriggerRef = useRef<HTMLButtonElement | null>(null);
  const drawerOpenerRef = useRef<HTMLElement | null>(null);
  const pendingFocusRef = useRef<{ opener: HTMLElement | null; fallback: HTMLElement | null } | null>(null);
  const focusFrameRef = useRef<number | null>(null);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const appStateRef = useRef<AppState | null>(null);
  const healthScheduleVersionRef = useRef(0);
  const healthScheduleSyncedRef = useRef(false);
  const healthRuntimePollRunningRef = useRef(false);
  const lockedGestureRef = useRef<{
    instanceId: string;
    startX: number;
    startY: number;
    triggered: boolean;
  } | null>(null);
  const ready = appState !== null;
  const modalOpen = drawerOpen;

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

          if (reconciled.changed) {
            persistState(initialState);
          } else {
            setAppState(initialState);
            appStateRef.current = initialState;
          }
          void syncHealthReminderRules(initialState.healthReminderRules, true).catch(() => undefined);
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
    function isForegroundVisible() {
      return document.visibilityState === "visible" && document.hasFocus();
    }

    function syncForegroundVisible() {
      void platform.syncHealthReminderWindowState(isForegroundVisible()).catch(() => undefined);
    }

    syncForegroundVisible();
    document.addEventListener("visibilitychange", syncForegroundVisible);
    window.addEventListener("focus", syncForegroundVisible);
    window.addEventListener("blur", syncForegroundVisible);

    return () => {
      document.removeEventListener("visibilitychange", syncForegroundVisible);
      window.removeEventListener("focus", syncForegroundVisible);
      window.removeEventListener("blur", syncForegroundVisible);
    };
  }, [platform]);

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

    async function pollHealthRuntime() {
      if (disposed || healthRuntimePollRunningRef.current) {
        return;
      }

      const currentState = appStateRef.current;
      if (!currentState) {
        return;
      }

      healthRuntimePollRunningRef.current = true;

      try {
        if (!healthScheduleSyncedRef.current) {
          await syncHealthReminderRules(currentState.healthReminderRules, false).catch(() => undefined);
          return;
        }

        const snapshot = await platform.takeHealthReminderRuntimeSnapshot();
        if (!disposed) {
          applyHealthRuntimeSnapshot(snapshot);
        }
      } catch {
        if (!disposed) {
          setHealthNotificationError("无法读取提醒调度状态，请保持应用运行并重试");
        }
      } finally {
        healthRuntimePollRunningRef.current = false;
      }
    }

    function handleVisibilityChange() {
      if (document.visibilityState === "visible") {
        void pollHealthRuntime();
      }
    }

    const timer = window.setInterval(() => {
      void pollHealthRuntime();
    }, HEALTH_RUNTIME_POLL_MS);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      disposed = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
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
    if (!healthForegroundAlert) {
      return undefined;
    }

    const timer = window.setTimeout(() => {
      setHealthForegroundAlert(null);
    }, 4500);

    return () => {
      window.clearTimeout(timer);
    };
  }, [healthForegroundAlert]);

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
  }, [drawerOpen, modalOpen, ready]);

  const statuses = useMemo(() => {
    if (!appState) {
      return {
        "health-reminder": "not-added",
        "json-tools": "not-added",
        "qr-code-generator": "not-added",
        "ai-news": "not-added",
        "github-trending": "not-added",
      } satisfies Record<PluginId, "not-added" | "visible" | "hidden">;
    }

    return {
      "health-reminder": getPluginDrawerStatus(appState, "health-reminder"),
      "json-tools": getPluginDrawerStatus(appState, "json-tools"),
      "qr-code-generator": getPluginDrawerStatus(appState, "qr-code-generator"),
      "ai-news": getPluginDrawerStatus(appState, "ai-news"),
      "github-trending": getPluginDrawerStatus(appState, "github-trending"),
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
  const hasVisibleHealthPlugin = visiblePlugins.some(({ instance }) => instance.pluginId === "health-reminder");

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

  function syncHealthReminderRules(
    rules: AppState["healthReminderRules"],
    incrementVersion: boolean,
  ): Promise<void> {
    if (incrementVersion) {
      healthScheduleVersionRef.current += 1;
    }
    const version = healthScheduleVersionRef.current;
    healthScheduleSyncedRef.current = false;

    return platform.syncHealthReminderRules(version, rules)
      .then(() => {
        if (healthScheduleVersionRef.current === version) {
          healthScheduleSyncedRef.current = true;
          setHealthNotificationError(null);
        }
      })
      .catch((error) => {
        if (healthScheduleVersionRef.current === version) {
          setHealthNotificationError("提醒调度同步失败，请保持应用运行并重试");
        }
        throw error;
      });
  }

  function applyHealthRuntimeSnapshot(snapshot: HealthReminderRuntimeSnapshot) {
    const currentState = appStateRef.current;
    if (!currentState) {
      return;
    }

    const versionMatches = snapshot.version === healthScheduleVersionRef.current;
    const runtimeRulesById = new Map(snapshot.rules.map((rule) => [rule.id, rule] as const));
    let rulesChanged = false;

    const nextRules = versionMatches
      ? currentState.healthReminderRules.map((rule) => {
          const runtimeRule = runtimeRulesById.get(rule.id);
          if (!runtimeRule) {
            return rule;
          }

          if (
            rule.lastTriggeredAt === runtimeRule.lastTriggeredAt &&
            rule.nextTriggerAt === runtimeRule.nextTriggerAt &&
            rule.updatedAt === runtimeRule.updatedAt
          ) {
            return rule;
          }

          rulesChanged = true;
          return {
            ...rule,
            lastTriggeredAt: runtimeRule.lastTriggeredAt,
            nextTriggerAt: runtimeRule.nextTriggerAt,
            updatedAt: runtimeRule.updatedAt,
          };
        })
      : currentState.healthReminderRules;

    const diagnosticsChanged =
      snapshot.notificationsSentDelta !== 0 || snapshot.notificationFailuresDelta !== 0;
    const nextState: AppState =
      rulesChanged || diagnosticsChanged
        ? {
            ...currentState,
            workspace: {
              ...currentState.workspace,
              updatedAt: new Date().toISOString(),
            },
            healthReminderRules: nextRules,
            diagnostics: {
              ...currentState.diagnostics,
              healthNotificationsSent:
                currentState.diagnostics.healthNotificationsSent + snapshot.notificationsSentDelta,
              notificationPermissionFailures:
                currentState.diagnostics.notificationPermissionFailures +
                snapshot.notificationFailuresDelta,
            },
          }
        : currentState;

    if (nextState !== currentState) {
      persistState(nextState);
    }

    if (snapshot.foregroundAlerts.length > 0) {
      setHealthForegroundAlert(snapshot.foregroundAlerts[snapshot.foregroundAlerts.length - 1]);
    }

    setHealthNotificationError(snapshot.runtimeError);

    if (!versionMatches) {
      void syncHealthReminderRules(appStateRef.current?.healthReminderRules ?? nextRules, false)
        .catch(() => undefined);
    }
  }

  function withState(updater: (state: AppState) => AppState, feedback?: string) {
    const currentState = appStateRef.current;
    if (!currentState) {
      return;
    }

    const nextState = updater(currentState);
    if (nextState === currentState) {
      return;
    }

    void persistState(nextState, feedback);
  }

  function closeDrawer() {
    setDrawerOpen(false);
    queueFocusTrigger(drawerOpenerRef.current, drawerTriggerRef.current);
  }

  function openDrawer(opener?: HTMLElement | null) {
    if (!ready) {
      return;
    }

    clearPendingFocus();
    drawerOpenerRef.current = opener ?? drawerTriggerRef.current;
    setDrawerOpen(true);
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
    lockedGestureRef.current = null;
    setLockFeedbackInstanceId(null);
    setOpenPluginMenuInstanceId((current) => current === instanceId ? null : current);
    setGithubTrendingSettingsInstanceId((current) => current === instanceId ? null : current);
    withState((state) => removePluginFromWorkbench(state, instanceId, new Date().toISOString()));
  }

  function handleTogglePluginLock(instanceId: string, locked: boolean) {
    setLockFeedbackInstanceId(null);
    withState((state) =>
      setPluginLayoutLocked(state, instanceId, locked, new Date().toISOString()),
    );
  }

  function handleCommitLayout(nextGridLayout: readonly GridLayoutItem[]) {
    withState(
      (state) => updateLayout(state, fromGridLayout(nextGridLayout), new Date().toISOString()),
      "已保存布局",
    );
  }

  function handleLockedPointerDown(
    event: ReactPointerEvent<HTMLElement>,
    instanceId: string,
    locked: boolean,
  ) {
    if (!locked || event.button !== 0) {
      return;
    }

    event.currentTarget.setPointerCapture?.(event.pointerId);
    lockedGestureRef.current = {
      instanceId,
      startX: event.clientX,
      startY: event.clientY,
      triggered: false,
    };
  }

  function handleLockedPointerMove(event: ReactPointerEvent<HTMLElement>) {
    const gesture = lockedGestureRef.current;
    if (!gesture || gesture.triggered) {
      return;
    }

    const distance = Math.hypot(
      event.clientX - gesture.startX,
      event.clientY - gesture.startY,
    );
    if (distance < 4) {
      return;
    }

    gesture.triggered = true;
    setLockFeedbackInstanceId(gesture.instanceId);
  }

  function handleLockedPointerEnd(event: ReactPointerEvent<HTMLElement>) {
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    lockedGestureRef.current = null;
  }

  function handleHealthReminderRulesChange(instanceId: string, rules: AppState["healthReminderRules"]) {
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
      healthReminderRules: [
        ...currentState.healthReminderRules.filter((rule) => rule.pluginInstanceId !== instanceId),
        ...rules.map((rule) => ({
          ...rule,
          pluginInstanceId: instanceId,
          updatedAt: rule.updatedAt || nowIso,
        })),
      ],
    };

    persistState(nextState, "已保存提醒");
    void syncHealthReminderRules(nextState.healthReminderRules, true).catch(() => undefined);
  }

  function handleGithubTrendingConfigChange(
    instanceId: string,
    config: GithubTrendingConfig,
  ) {
    withState((state) => {
      const target = state.pluginInstances.find((item) => item.instanceId === instanceId);
      if (target?.pluginId !== "github-trending") {
        return state;
      }

      const nowIso = new Date().toISOString();
      return {
        ...state,
        workspace: {
          ...state.workspace,
          updatedAt: nowIso,
        },
        pluginInstances: state.pluginInstances.map((item) =>
          item.instanceId === instanceId
            ? { ...item, config, updatedAt: nowIso }
            : item),
      };
    });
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
            <h1>花生桌面</h1>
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

        {healthNotificationError && !hasVisibleHealthPlugin ? (
          <div className="persistence-error" role="alert">
            <span>{healthNotificationError}</span>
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
              <p>从插件库添加健康提醒、JSON 工具、二维码生成器、AI资讯或 GitHub趋势。</p>
              <button className="primary-button" onClick={(event) => openDrawer(event.currentTarget)} type="button">
                打开插件库
              </button>
            </div>
          ) : (
            <GridLayoutComponent
              className="workbench-grid"
              cols={12}
              containerPadding={[0, 0]}
              draggableHandle=".plugin-card__drag-zone"
              isDraggable
              isResizable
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
              {visiblePlugins.map(({ instance, layout }) => {
                const standardSummary = createPluginSummary(instance.pluginId);
                const summaryLine =
                  instance.pluginId === "health-reminder"
                    ? HEALTH_PLUGIN_SUBTITLE
                    : standardSummary.lines[0];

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
                      <div
                        className={`plugin-card__title plugin-card__drag-zone ${layout.locked
                          ? "plugin-card__drag-zone--locked"
                          : "plugin-card__drag-zone--unlocked"}`}
                        data-testid={`${instance.instanceId}-drag-zone`}
                        onPointerCancel={handleLockedPointerEnd}
                        onPointerDown={(event) =>
                          handleLockedPointerDown(event, instance.instanceId, layout.locked)}
                        onPointerMove={handleLockedPointerMove}
                        onPointerUp={handleLockedPointerEnd}
                      >
                        <div>
                          <h2>{instance.title}</h2>
                          {summaryLine ? <p>{summaryLine}</p> : null}
                        </div>
                      </div>
                      <div className="plugin-card__actions plugin-card__header-actions">
                        <button
                          aria-label={`${layout.locked ? "解锁" : "锁定"} ${instance.title}`}
                          className={`icon-button ${lockFeedbackInstanceId === instance.instanceId
                            ? "icon-button--lock-feedback"
                            : ""}`}
                          onAnimationEnd={() => setLockFeedbackInstanceId(null)}
                          onClick={() =>
                            handleTogglePluginLock(instance.instanceId, !layout.locked)}
                          title={layout.locked ? "解锁插件" : "锁定插件"}
                          type="button"
                        >
                          {layout.locked
                            ? <Lock aria-hidden="true" size={16} />
                            : <Unlock aria-hidden="true" size={16} />}
                        </button>
                        {instance.pluginId === "github-trending" ? (
                          <div
                            className="plugin-card__menu-anchor"
                            onKeyDown={(event) => {
                              if (event.key === "Escape") {
                                event.preventDefault();
                                event.stopPropagation();
                                setOpenPluginMenuInstanceId(null);
                              }
                            }}
                          >
                            <button
                              aria-expanded={openPluginMenuInstanceId === instance.instanceId}
                              aria-haspopup="menu"
                              aria-label={`打开 ${instance.title} 菜单`}
                              className="icon-button"
                              onClick={() => setOpenPluginMenuInstanceId((current) =>
                                current === instance.instanceId ? null : instance.instanceId)}
                              title={`${instance.title} 菜单`}
                              type="button"
                            >
                              <MoreHorizontal aria-hidden="true" size={16} />
                            </button>
                            {openPluginMenuInstanceId === instance.instanceId ? (
                              <div
                                className="plugin-card__menu"
                                onBlur={(event) => {
                                  const nextTarget = event.relatedTarget;
                                  if (!(nextTarget instanceof Node) ||
                                    !event.currentTarget.contains(nextTarget)) {
                                    setOpenPluginMenuInstanceId(null);
                                  }
                                }}
                                role="menu"
                              >
                                <button
                                  onClick={() => {
                                    setOpenPluginMenuInstanceId(null);
                                    setGithubTrendingSettingsInstanceId(instance.instanceId);
                                  }}
                                  role="menuitem"
                                  type="button"
                                >
                                  <Settings aria-hidden="true" size={15} />
                                  <span>设置</span>
                                </button>
                              </div>
                            ) : null}
                          </div>
                        ) : null}
                        <button
                          aria-label={`从工作台移除 ${instance.title}`}
                          className="icon-button"
                          onClick={() => handleRemovePlugin(instance.instanceId)}
                          title="从工作台移除"
                          type="button"
                        >
                          <Trash2 aria-hidden="true" size={16} />
                        </button>
                      </div>
                    </div>

                  {instance.pluginId === "health-reminder" && appState ? (
                    <div className="plugin-card__body plugin-card__body--health">
                      <HealthReminderPlugin
                        notificationRuntimeError={healthNotificationError}
                        onNotificationPermissionGranted={() => {
                          setHealthNotificationError(null);
                          void platform.clearHealthReminderRuntimeError().catch(() => undefined);
                        }}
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
                  ) : instance.pluginId === "github-trending" ? (
                    <div className="plugin-card__body plugin-card__body--github-trending">
                      <GitHubTrendingPlugin
                        config={instance.config}
                        onConfigChange={(config) =>
                          handleGithubTrendingConfigChange(instance.instanceId, config)}
                        onSettingsClose={() => setGithubTrendingSettingsInstanceId((current) =>
                          current === instance.instanceId ? null : current)}
                        settingsOpen={githubTrendingSettingsInstanceId === instance.instanceId}
                      />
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

      </div>

      <PluginDrawer
        onAdd={handleAddPlugin}
        onClose={closeDrawer}
        onRestore={handleRestorePlugin}
        open={drawerOpen}
        statuses={statuses}
      />

      {toastMessage ? (
        <div aria-live="polite" className="toast" role="status">
          {toastMessage}
        </div>
      ) : null}

      {healthForegroundAlert ? (
        <div aria-live="polite" className="toast health-foreground-toast" role="status">
          <span className="health-foreground-toast__context">健康提醒</span>
          <strong>{healthForegroundAlert.title}</strong>
          <span>{healthForegroundAlert.message}</span>
        </div>
      ) : null}
    </main>
  );
}
