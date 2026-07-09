import { useEffect, useMemo, useRef, useState, type ComponentType, type KeyboardEvent as ReactKeyboardEvent } from "react";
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
import { PluginDrawer } from "./PluginDrawer";
import { SettingsDialog } from "./SettingsDialog";

type WorkbenchPageProps = {
  platform: PlatformBridge;
};

type QuickAction = "drawer" | "edit" | "settings";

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

const GridLayoutComponent = GridLayout as unknown as ComponentType<Record<string, unknown>>;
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
  if (pluginId === "health-reminder") {
    return {
      lines: ["下一次 15:45 · 站起来活动一下", "2 条已启用"],
      accent: "health",
      primary: "新增提醒",
      rows: ["站起来活动一下 · 45 分钟", "喝水 · 11:30"],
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
    lines: ["生成与解码模式占位", "本地图片选择与预览壳层"],
    accent: "qr",
    primary: "生成",
    rows: ["输入内容", "二维码预览"],
  };
}

export function WorkbenchPage({ platform }: WorkbenchPageProps) {
  const [appState, setAppState] = useState<AppState | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [editingLayout, setEditingLayout] = useState(false);
  const [quickActionsOpen, setQuickActionsOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [dataFilePath, setDataFilePath] = useState<string | null>(null);
  const [notificationPermissionStatus, setNotificationPermissionStatus] =
    useState<NotificationPermissionStatus | null>(null);
  const [gridWidth, setGridWidth] = useState(0);
  const [openMenuInstanceId, setOpenMenuInstanceId] = useState<string | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const workbenchRef = useRef<HTMLElement | null>(null);
  const drawerTriggerRef = useRef<HTMLButtonElement | null>(null);
  const settingsTriggerRef = useRef<HTMLButtonElement | null>(null);
  const quickDrawerTriggerRef = useRef<HTMLButtonElement | null>(null);
  const quickEditTriggerRef = useRef<HTMLButtonElement | null>(null);
  const quickSettingsTriggerRef = useRef<HTMLButtonElement | null>(null);
  const drawerOpenerRef = useRef<HTMLElement | null>(null);
  const settingsOpenerRef = useRef<HTMLElement | null>(null);
  const pendingFocusRef = useRef<{ opener: HTMLElement | null; fallback: HTMLElement | null } | null>(null);
  const focusFrameRef = useRef<number | null>(null);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const ready = appState !== null;
  const modalOpen = drawerOpen || settingsOpen;

  useEffect(() => {
    let disposed = false;

    void (async () => {
      const savedState = await platform.loadAppState();
      if (disposed) {
        return;
      }

      setAppState(savedState ?? createEmptyAppState(new Date().toISOString()));
    })();

    return () => {
      disposed = true;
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
      } satisfies Record<PluginId, "not-added" | "visible" | "hidden">;
    }

    return {
      "health-reminder": getPluginDrawerStatus(appState, "health-reminder"),
      "json-tools": getPluginDrawerStatus(appState, "json-tools"),
      "qr-code-generator": getPluginDrawerStatus(appState, "qr-code-generator"),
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

  function persistState(nextState: AppState, feedback?: string) {
    setAppState(nextState);
    const saveTask = saveQueueRef.current
      .catch(() => undefined)
      .then(async () => {
        await platform.saveAppState(nextState);
        if (feedback) {
          setToastMessage(feedback);
        }
      });

    saveQueueRef.current = saveTask.catch(() => undefined);
    void saveTask.catch(() => undefined);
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

  function handleQuickAction(action: QuickAction) {
    if (!ready) {
      return;
    }

    if (action === "edit") {
      toggleEditing();
      return;
    }

    openSettings();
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

        <section aria-label="工作台" className="workbench" ref={workbenchRef} tabIndex={-1}>
          {appState === null ? (
            <div className="workbench-empty">
              <p>工作台加载中</p>
            </div>
          ) : visiblePlugins.length === 0 ? (
            <div className="workbench-empty">
              <h2>还没有工具在工作台上</h2>
              <p>从插件库添加健康提醒、JSON 工具或二维码生成器。</p>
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
              resizeHandle={
                <div aria-hidden="true" className="resize-handle">
                  <span />
                </div>
              }
              rowHeight={96}
              width={gridWidth}
            >
              {visiblePlugins.map(({ instance }) => {
                const summary = createPluginSummary(instance.pluginId);

                return (
                  <article
                    aria-label={`${instance.title}卡片`}
                    className={`plugin-card plugin-card--${summary.accent}`}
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
                        <p>{summary.lines[0]}</p>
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

                  <div className="plugin-card__body">
                    <div className="plugin-card__actions">
                      <button className="ghost-button" data-card-primary-action="true" type="button">
                        {summary.primary}
                      </button>
                    </div>
                    <p className="plugin-card__hint">{summary.lines[1]}</p>
                    <div className="plugin-card__placeholder">
                      {summary.rows.map((row) => (
                        <div className="plugin-card__slot" key={row}>
                          {row}
                        </div>
                      ))}
                    </div>
                  </div>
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
              ref={quickSettingsTriggerRef}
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
              onClick={() => handleQuickAction("edit")}
              ref={quickEditTriggerRef}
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
              ref={quickDrawerTriggerRef}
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
