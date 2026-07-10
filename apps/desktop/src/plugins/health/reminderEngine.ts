import type { HealthReminderRule } from "@pwc/storage";

export const DEFAULT_HEALTH_REMINDER_INSTANCE_ID = "health-reminder-main";

export type IntervalRuleInput = {
  title: string;
  message: string;
  intervalMinutes: number;
  enabled: boolean;
};

export type FixedTimeRuleInput = {
  title: string;
  message: string;
  fixedTime: string;
  enabled: boolean;
};

const fixedTimePattern = /^([01]\d|2[0-3]):([0-5]\d)$/;

function normalizeText(value: string): string {
  return value.trim();
}

function createRuleId(now: Date): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  return `health-rule-${now.getTime()}`;
}

function validateBaseInput(title: string, message: string): string | null {
  if (normalizeText(title).length === 0) {
    return "标题不能为空";
  }

  if (normalizeText(message).length === 0) {
    return "提醒文案不能为空";
  }

  return null;
}

function parseFixedTime(fixedTime: string): { hour: number; minute: number } | null {
  const match = fixedTimePattern.exec(fixedTime);
  if (!match) {
    return null;
  }

  return {
    hour: Number(match[1]),
    minute: Number(match[2]),
  };
}

export function validateIntervalRuleInput(input: IntervalRuleInput): string | null {
  const baseError = validateBaseInput(input.title, input.message);
  if (baseError) {
    return baseError;
  }

  if (!Number.isInteger(input.intervalMinutes) || input.intervalMinutes <= 0) {
    return "间隔分钟数必须是正整数";
  }

  return null;
}

export function validateFixedTimeRuleInput(input: FixedTimeRuleInput): string | null {
  const baseError = validateBaseInput(input.title, input.message);
  if (baseError) {
    return baseError;
  }

  if (!parseFixedTime(input.fixedTime)) {
    return "固定时间必须是合法的 HH:mm";
  }

  return null;
}

export function calculateNextTriggerAt(rule: HealthReminderRule, now: Date): string | null {
  if (!rule.enabled) {
    return null;
  }

  if (rule.mode === "interval") {
    const intervalMinutes = rule.intervalMinutes;
    if (intervalMinutes === null || !Number.isInteger(intervalMinutes) || intervalMinutes <= 0) {
      return null;
    }

    return new Date(now.getTime() + intervalMinutes * 60_000).toISOString();
  }

  if (!rule.fixedTime) {
    return null;
  }

  const parsedTime = parseFixedTime(rule.fixedTime);
  if (!parsedTime) {
    return null;
  }

  const triggerAt = new Date(now);
  triggerAt.setHours(parsedTime.hour, parsedTime.minute, 0, 0);

  if (triggerAt.getTime() <= now.getTime()) {
    triggerAt.setDate(triggerAt.getDate() + 1);
  }

  return triggerAt.toISOString();
}

export function isReminderDue(rule: HealthReminderRule, now: Date): boolean {
  if (!rule.enabled || !rule.nextTriggerAt) {
    return false;
  }

  const triggerTime = new Date(rule.nextTriggerAt).getTime();
  return !Number.isNaN(triggerTime) && triggerTime <= now.getTime();
}

export function rescheduleMissedRules(
  rules: HealthReminderRule[],
  now: Date,
): { rules: HealthReminderRule[]; changed: boolean } {
  let changed = false;
  const nowIso = now.toISOString();
  const nextRules = rules.map((rule) => {
    if (!isReminderDue(rule, now)) {
      return rule;
    }

    changed = true;
    return {
      ...rule,
      nextTriggerAt: calculateNextTriggerAt(rule, now),
      updatedAt: nowIso,
    };
  });

  return { rules: nextRules, changed };
}

export function createIntervalRule(input: IntervalRuleInput, now: Date): HealthReminderRule {
  const error = validateIntervalRuleInput(input);
  if (error) {
    throw new Error(error);
  }

  const nowIso = now.toISOString();
  const rule: HealthReminderRule = {
    id: createRuleId(now),
    pluginInstanceId: DEFAULT_HEALTH_REMINDER_INSTANCE_ID,
    enabled: input.enabled,
    mode: "interval",
    title: normalizeText(input.title),
    message: normalizeText(input.message),
    intervalMinutes: input.intervalMinutes,
    fixedTime: null,
    lastTriggeredAt: null,
    nextTriggerAt: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  return {
    ...rule,
    nextTriggerAt: calculateNextTriggerAt(rule, now),
  };
}

export function createFixedTimeRule(input: FixedTimeRuleInput, now: Date): HealthReminderRule {
  const error = validateFixedTimeRuleInput(input);
  if (error) {
    throw new Error(error);
  }

  const nowIso = now.toISOString();
  const rule: HealthReminderRule = {
    id: createRuleId(now),
    pluginInstanceId: DEFAULT_HEALTH_REMINDER_INSTANCE_ID,
    enabled: input.enabled,
    mode: "fixed-time",
    title: normalizeText(input.title),
    message: normalizeText(input.message),
    intervalMinutes: null,
    fixedTime: input.fixedTime,
    lastTriggeredAt: null,
    nextTriggerAt: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  return {
    ...rule,
    nextTriggerAt: calculateNextTriggerAt(rule, now),
  };
}
