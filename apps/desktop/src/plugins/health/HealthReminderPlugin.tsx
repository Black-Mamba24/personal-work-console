import { useEffect, useMemo, useRef, useState } from "react";
import type { HealthReminderRule } from "@pwc/storage";
import { Pencil, Trash2 } from "lucide-react";
import type { NotificationPermissionStatus, PlatformBridge } from "../../app/platform";
import {
  DEFAULT_HEALTH_REMINDER_INSTANCE_ID,
  calculateNextTriggerAt,
  createFixedTimeRule,
  createIntervalRule,
  validateFixedTimeRuleInput,
  validateIntervalRuleInput,
} from "./reminderEngine";

type HealthReminderPluginProps = {
  rules: HealthReminderRule[];
  onRulesChange: (rules: HealthReminderRule[]) => void;
  platform: PlatformBridge;
  notificationRuntimeError?: string | null;
  onNotificationPermissionGranted?: () => void;
};

type RuleDraft = {
  title: string;
  message: string;
  enabled: boolean;
  mode: HealthReminderRule["mode"];
  intervalMinutes: string;
  fixedTime: string;
};

type EditorState = {
  kind: "create" | "edit";
  ruleId: string | null;
  draft: RuleDraft;
};

function createEmptyDraft(mode: HealthReminderRule["mode"] = "interval"): RuleDraft {
  return {
    title: "",
    message: "",
    enabled: true,
    mode,
    intervalMinutes: "45",
    fixedTime: "18:30",
  };
}

function toRuleDraft(rule: HealthReminderRule): RuleDraft {
  return {
    title: rule.title,
    message: rule.message,
    enabled: rule.enabled,
    mode: rule.mode,
    intervalMinutes: rule.intervalMinutes === null ? "45" : String(rule.intervalMinutes),
    fixedTime: rule.fixedTime ?? "18:30",
  };
}

function formatNextTriggerAt(nextTriggerAt: string | null): string {
  if (!nextTriggerAt) {
    return "未计划";
  }

  const date = new Date(nextTriggerAt);
  if (Number.isNaN(date.getTime())) {
    return "未计划";
  }

  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

function modeLabel(mode: HealthReminderRule["mode"]): string {
  return mode === "interval" ? "间隔提醒" : "固定时间";
}

function scheduleLabel(rule: HealthReminderRule): string {
  if (rule.mode === "interval") {
    return `${rule.intervalMinutes ?? "-"} 分钟`;
  }

  return rule.fixedTime ?? "--:--";
}

function replaceRule(rules: HealthReminderRule[], nextRule: HealthReminderRule): HealthReminderRule[] {
  return rules.map((rule) => (rule.id === nextRule.id ? nextRule : rule));
}

function resolvePermissionText(status: NotificationPermissionStatus | null): {
  title: string;
  description: string;
} | null {
  if (status === "granted" || status === null) {
    return null;
  }

  if (status === "denied") {
    return {
      title: "通知权限不可用",
      description: "请在系统设置 > 通知中允许花生桌面发送通知。",
    };
  }

  return {
    title: "通知权限尚未开启",
    description: "请在系统设置 > 通知中允许花生桌面发送通知。",
  };
}

export function HealthReminderPlugin({
  rules,
  onRulesChange,
  platform,
  notificationRuntimeError = null,
  onNotificationPermissionGranted,
}: HealthReminderPluginProps) {
  const [editorState, setEditorState] = useState<EditorState | null>(null);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [notificationPermissionStatus, setNotificationPermissionStatus] =
    useState<NotificationPermissionStatus | null>(null);
  const [permissionLoadError, setPermissionLoadError] = useState(false);
  const [permissionRequestError, setPermissionRequestError] = useState<string | null>(null);
  const onNotificationPermissionGrantedRef = useRef(onNotificationPermissionGranted);

  useEffect(() => {
    onNotificationPermissionGrantedRef.current = onNotificationPermissionGranted;
  }, [onNotificationPermissionGranted]);

  useEffect(() => {
    let disposed = false;

    void platform.getNotificationPermissionStatus()
      .then((status) => {
        if (!disposed) {
          setNotificationPermissionStatus(status);
          setPermissionLoadError(false);
          if (status === "granted") {
            onNotificationPermissionGrantedRef.current?.();
          }
        }
      })
      .catch(() => {
        if (!disposed) {
          setPermissionLoadError(true);
        }
      });

    return () => {
      disposed = true;
    };
  }, [platform]);

  const permissionMessage = useMemo(
    () => resolvePermissionText(notificationPermissionStatus),
    [notificationPermissionStatus],
  );
  const enabledCount = useMemo(() => rules.filter((rule) => rule.enabled).length, [rules]);
  const nextRule = useMemo(() => {
    return rules
      .filter((rule) => rule.enabled && rule.nextTriggerAt)
      .sort((left, right) => {
        return new Date(left.nextTriggerAt ?? 0).getTime() - new Date(right.nextTriggerAt ?? 0).getTime();
      })[0] ?? null;
  }, [rules]);

  function openCreateEditor() {
    setEditorState({
      kind: "create",
      ruleId: null,
      draft: createEmptyDraft(),
    });
    setEditorError(null);
  }

  function openEditEditor(rule: HealthReminderRule) {
    setEditorState({
      kind: "edit",
      ruleId: rule.id,
      draft: toRuleDraft(rule),
    });
    setEditorError(null);
  }

  function closeEditor() {
    setEditorState(null);
    setEditorError(null);
  }

  function updateEditorDraft(patch: Partial<RuleDraft>) {
    setEditorState((current) => {
      if (!current) {
        return current;
      }

      return {
        ...current,
        draft: {
          ...current.draft,
          ...patch,
        },
      };
    });
  }

  function handleModeChange(mode: HealthReminderRule["mode"]) {
    updateEditorDraft({ mode });
  }

  function handleSaveEditor() {
    if (!editorState) {
      return;
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const { draft } = editorState;

    if (draft.mode === "interval") {
      const input = {
        title: draft.title,
        message: draft.message,
        intervalMinutes: Number(draft.intervalMinutes),
        enabled: draft.enabled,
      };
      const error = validateIntervalRuleInput(input);

      if (error) {
        setEditorError(error);
        return;
      }

      if (editorState.kind === "create") {
        onRulesChange([
          ...rules,
          {
            ...createIntervalRule(input, now),
            pluginInstanceId: DEFAULT_HEALTH_REMINDER_INSTANCE_ID,
          },
        ]);
        closeEditor();
        return;
      }

      const currentRule = rules.find((rule) => rule.id === editorState.ruleId);
      if (!currentRule) {
        return;
      }

      const scheduleChanged =
        currentRule.mode !== "interval" ||
        currentRule.intervalMinutes !== input.intervalMinutes ||
        currentRule.enabled !== input.enabled;
      const candidateRule: HealthReminderRule = {
        ...currentRule,
        enabled: input.enabled,
        mode: "interval",
        title: input.title.trim(),
        message: input.message.trim(),
        intervalMinutes: input.intervalMinutes,
        fixedTime: null,
        updatedAt: nowIso,
      };

      onRulesChange(
        replaceRule(rules, {
          ...candidateRule,
          nextTriggerAt: !candidateRule.enabled
            ? null
            : scheduleChanged || !currentRule.nextTriggerAt
              ? calculateNextTriggerAt(candidateRule, now)
              : currentRule.nextTriggerAt,
        }),
      );
      closeEditor();
      return;
    }

    const input = {
      title: draft.title,
      message: draft.message,
      fixedTime: draft.fixedTime,
      enabled: draft.enabled,
    };
    const error = validateFixedTimeRuleInput(input);

    if (error) {
      setEditorError(error);
      return;
    }

    if (editorState.kind === "create") {
      onRulesChange([
        ...rules,
        {
          ...createFixedTimeRule(input, now),
          pluginInstanceId: DEFAULT_HEALTH_REMINDER_INSTANCE_ID,
        },
      ]);
      closeEditor();
      return;
    }

    const currentRule = rules.find((rule) => rule.id === editorState.ruleId);
    if (!currentRule) {
      return;
    }

    const scheduleChanged =
      currentRule.mode !== "fixed-time" ||
      currentRule.fixedTime !== input.fixedTime ||
      currentRule.enabled !== input.enabled;
    const candidateRule: HealthReminderRule = {
      ...currentRule,
      enabled: input.enabled,
      mode: "fixed-time",
      title: input.title.trim(),
      message: input.message.trim(),
      intervalMinutes: null,
      fixedTime: input.fixedTime,
      updatedAt: nowIso,
    };

    onRulesChange(
      replaceRule(rules, {
        ...candidateRule,
        nextTriggerAt: !candidateRule.enabled
          ? null
          : scheduleChanged || !currentRule.nextTriggerAt
            ? calculateNextTriggerAt(candidateRule, now)
            : currentRule.nextTriggerAt,
      }),
    );
    closeEditor();
  }

  function handleDeleteRule(ruleId: string) {
    onRulesChange(rules.filter((rule) => rule.id !== ruleId));
    setEditorState((current) => (current?.ruleId === ruleId ? null : current));
    setEditorError(null);
  }

  async function handleRequestNotificationPermission() {
    setPermissionRequestError(null);
    try {
      const status = await platform.requestNotificationPermission();
      setNotificationPermissionStatus(status);
      setPermissionLoadError(false);
      if (status === "granted") {
        onNotificationPermissionGrantedRef.current?.();
      }
    } catch {
      setPermissionRequestError("无法请求通知权限，请在系统设置中开启。");
    }
  }

  return (
    <div className="health-reminder">
      <div className="health-reminder__toolbar">
        <span>
          {enabledCount} 条已启用 · {nextRule
            ? `下一条 ${formatNextTriggerAt(nextRule.nextTriggerAt)}`
            : "暂无下一条"}
        </span>
        <button className="secondary-button" onClick={openCreateEditor} type="button">
          新增提醒
        </button>
      </div>

      {permissionLoadError ? (
        <div className="health-reminder__permission" role="alert">
          <strong>无法读取通知权限，请重试</strong>
        </div>
      ) : permissionMessage ? (
        <div className="health-reminder__permission" role="status">
          <strong>{permissionMessage.title}</strong>
          <p>{permissionMessage.description}</p>
          {notificationPermissionStatus === "prompt" ? (
            <button
              className="secondary-button"
              onClick={() => void handleRequestNotificationPermission()}
              type="button"
            >
              开启通知
            </button>
          ) : null}
          {permissionRequestError ? <p role="alert">{permissionRequestError}</p> : null}
        </div>
      ) : notificationRuntimeError ? (
        <div className="health-reminder__permission" role="alert">
          <strong>{notificationRuntimeError}</strong>
        </div>
      ) : null}

      <section className="health-reminder__section" aria-label="提醒规则">
        {editorState ? (
          <div
            aria-label="提醒编辑面板"
            className="health-reminder__editor"
            role="tabpanel"
          >
            <div className="health-reminder__editor-header">
              <strong>{editorState.kind === "create" ? "新建提醒" : "编辑提醒"}</strong>
            </div>

            <div
              aria-label="提醒模式"
              className="health-reminder__segmented"
              role="tablist"
            >
              <button
                aria-selected={editorState.draft.mode === "interval"}
                className={`health-reminder__segment ${
                  editorState.draft.mode === "interval" ? "health-reminder__segment--active" : ""
                }`}
                onClick={() => handleModeChange("interval")}
                role="tab"
                type="button"
              >
                间隔
              </button>
              <button
                aria-selected={editorState.draft.mode === "fixed-time"}
                className={`health-reminder__segment ${
                  editorState.draft.mode === "fixed-time" ? "health-reminder__segment--active" : ""
                }`}
                onClick={() => handleModeChange("fixed-time")}
                role="tab"
                type="button"
              >
                固定时间
              </button>
            </div>

            <div className="health-reminder__form-grid">
              <input
                aria-label="提醒标题"
                onChange={(event) => updateEditorDraft({ title: event.target.value })}
                placeholder="标题"
                type="text"
                value={editorState.draft.title}
              />
              <input
                aria-label="提醒文案"
                onChange={(event) => updateEditorDraft({ message: event.target.value })}
                placeholder="提醒文案"
                type="text"
                value={editorState.draft.message}
              />
              {editorState.draft.mode === "interval" ? (
                <div className="health-reminder__input-group">
                  <input
                    aria-label="间隔分钟数"
                    min={1}
                    onChange={(event) => updateEditorDraft({ intervalMinutes: event.target.value })}
                    placeholder="间隔分钟数"
                    step={1}
                    type="number"
                    value={editorState.draft.intervalMinutes}
                  />
                  <span className="health-reminder__input-unit">分钟</span>
                </div>
              ) : (
                <input
                  aria-label="固定时间"
                  onChange={(event) => updateEditorDraft({ fixedTime: event.target.value })}
                  type="time"
                  value={editorState.draft.fixedTime}
                />
              )}
            </div>

            <div className="health-reminder__rule-meta">
              <label className="health-reminder__checkbox">
                <input
                  checked={editorState.draft.enabled}
                  onChange={(event) => updateEditorDraft({ enabled: event.target.checked })}
                  type="checkbox"
                />
                <span>启用</span>
              </label>
            </div>

            {editorError ? (
              <p className="health-reminder__error">{editorError}</p>
            ) : null}

            <div className="health-reminder__rule-actions">
              <button className="secondary-button" onClick={handleSaveEditor} type="button">
                保存提醒
              </button>
              <button className="ghost-button" onClick={closeEditor} type="button">
                取消
              </button>
            </div>
          </div>
        ) : null}

        {rules.length === 0 ? (
          <p className="health-reminder__empty">还没有提醒规则。</p>
        ) : (
          <div className="health-reminder__rule-list">
            {rules.map((rule) => (
              <article className="health-reminder__rule" key={rule.id}>
                <div className="health-reminder__rule-summary">
                  <div>
                    <strong>{rule.title}</strong>
                    <p>{rule.message}</p>
                  </div>
                  <div className="health-reminder__rule-badges">
                    <span>{modeLabel(rule.mode)}</span>
                    <span>{scheduleLabel(rule)}</span>
                    <span>{rule.enabled ? "已启用" : "已停用"}</span>
                  </div>
                </div>

                <div className="health-reminder__rule-footer">
                  <span>下次触发：{formatNextTriggerAt(rule.nextTriggerAt)}</span>
                  <div className="health-reminder__rule-actions">
                    <button
                      aria-label={`编辑 ${rule.title}`}
                      className="icon-button"
                      onClick={() => openEditEditor(rule)}
                      title="编辑"
                      type="button"
                    >
                      <Pencil aria-hidden="true" size={15} />
                    </button>
                    <button
                      aria-label={`删除 ${rule.title}`}
                      className="icon-button"
                      onClick={() => handleDeleteRule(rule.id)}
                      title="删除"
                      type="button"
                    >
                      <Trash2 aria-hidden="true" size={15} />
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
