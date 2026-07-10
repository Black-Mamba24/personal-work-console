import { describe, expect, it } from "vitest";
import {
  calculateNextTriggerAt,
  createFixedTimeRule,
  createIntervalRule,
  rescheduleMissedRules,
} from "./reminderEngine";

describe("reminderEngine", () => {
  it("间隔提醒从保存时刻加间隔计算下一次触发", () => {
    const rule = createIntervalRule(
      { title: "站起来", message: "喝水走动", intervalMinutes: 45, enabled: true },
      new Date("2026-07-09T10:00:00.000Z"),
    );

    expect(rule.nextTriggerAt).toBe("2026-07-09T10:45:00.000Z");
  });

  it("错过的间隔提醒从恢复时刻重新计算且不标记为已触发", () => {
    const rule = createIntervalRule(
      { title: "站起来", message: "活动", intervalMinutes: 45, enabled: true },
      new Date("2026-07-10T08:00:00.000Z"),
    );

    const result = rescheduleMissedRules([rule], new Date("2026-07-10T10:00:00.000Z"));

    expect(result.changed).toBe(true);
    expect(result.rules[0]).toMatchObject({
      lastTriggeredAt: null,
      nextTriggerAt: "2026-07-10T10:45:00.000Z",
      updatedAt: "2026-07-10T10:00:00.000Z",
    });
  });

  it("错过的固定时间提醒重排到下一次本地时间且不标记为已触发", () => {
    const createdAt = new Date(2026, 6, 10, 10, 0, 0, 0);
    const resumedAt = new Date(2026, 6, 10, 20, 0, 0, 0);
    const rule = createFixedTimeRule(
      { title: "复盘", message: "收尾", fixedTime: "18:30", enabled: true },
      createdAt,
    );

    const result = rescheduleMissedRules([rule], resumedAt);
    const nextTriggerAt = new Date(result.rules[0].nextTriggerAt!);

    expect(result.changed).toBe(true);
    expect(result.rules[0].lastTriggeredAt).toBeNull();
    expect(nextTriggerAt.getDate()).toBe(resumedAt.getDate() + 1);
    expect(nextTriggerAt.getHours()).toBe(18);
    expect(nextTriggerAt.getMinutes()).toBe(30);
  });

  it("尚未到期的提醒保持对象引用不变", () => {
    const rule = createIntervalRule(
      { title: "站起来", message: "活动", intervalMinutes: 45, enabled: true },
      new Date("2026-07-10T10:00:00.000Z"),
    );

    const result = rescheduleMissedRules([rule], new Date("2026-07-10T10:10:00.000Z"));

    expect(result).toEqual({ rules: [rule], changed: false });
    expect(result.rules[0]).toBe(rule);
  });

  it("固定时间今天未到时安排今天触发", () => {
    const now = new Date(2026, 6, 9, 10, 0, 0, 0);
    const rule = createFixedTimeRule(
      { title: "喝水", message: "补充水分", fixedTime: "18:30", enabled: true },
      now,
    );

    const nextTriggerAt = new Date(rule.nextTriggerAt!);

    expect(nextTriggerAt.getFullYear()).toBe(now.getFullYear());
    expect(nextTriggerAt.getMonth()).toBe(now.getMonth());
    expect(nextTriggerAt.getDate()).toBe(now.getDate());
    expect(nextTriggerAt.getHours()).toBe(18);
    expect(nextTriggerAt.getMinutes()).toBe(30);
    expect(nextTriggerAt.getTime()).toBeGreaterThan(now.getTime());
  });

  it("固定时间今天已过时安排明天触发", () => {
    const now = new Date(2026, 6, 9, 20, 0, 0, 0);
    const rule = createFixedTimeRule(
      { title: "复盘", message: "收尾", fixedTime: "18:30", enabled: true },
      now,
    );

    const nextTriggerAt = new Date(rule.nextTriggerAt!);
    const expectedDate = new Date(now);
    expectedDate.setDate(expectedDate.getDate() + 1);

    expect(nextTriggerAt.getFullYear()).toBe(expectedDate.getFullYear());
    expect(nextTriggerAt.getMonth()).toBe(expectedDate.getMonth());
    expect(nextTriggerAt.getDate()).toBe(expectedDate.getDate());
    expect(nextTriggerAt.getHours()).toBe(18);
    expect(nextTriggerAt.getMinutes()).toBe(30);
    expect(nextTriggerAt.getTime()).toBeGreaterThan(now.getTime());
  });

  it("固定时间重新计算下一次触发时保持本地 HH:mm 语义", () => {
    const now = new Date(2026, 6, 9, 18, 31, 0, 0);
    const rule = createFixedTimeRule(
      { title: "复盘", message: "收尾", fixedTime: "18:30", enabled: true },
      new Date(2026, 6, 9, 10, 0, 0, 0),
    );

    const nextTriggerAt = new Date(calculateNextTriggerAt(rule, now)!);
    const expectedDate = new Date(now);
    expectedDate.setDate(expectedDate.getDate() + 1);

    expect(nextTriggerAt.getFullYear()).toBe(expectedDate.getFullYear());
    expect(nextTriggerAt.getMonth()).toBe(expectedDate.getMonth());
    expect(nextTriggerAt.getDate()).toBe(expectedDate.getDate());
    expect(nextTriggerAt.getHours()).toBe(18);
    expect(nextTriggerAt.getMinutes()).toBe(30);
  });

  it("停用规则没有下一次触发时间", () => {
    const rule = createIntervalRule(
      { title: "休息", message: "看远处", intervalMinutes: 30, enabled: false },
      new Date("2026-07-09T10:00:00.000Z"),
    );

    expect(calculateNextTriggerAt(rule, new Date("2026-07-09T10:00:00.000Z"))).toBeNull();
  });

  it("间隔提醒要求正整数分钟", () => {
    expect(() =>
      createIntervalRule(
        { title: "站起来", message: "活动", intervalMinutes: 0, enabled: true },
        new Date("2026-07-09T10:00:00.000Z"),
      ),
    ).toThrow("间隔分钟数必须是正整数");
  });

  it("固定时间要求合法 HH:mm", () => {
    expect(() =>
      createFixedTimeRule(
        { title: "喝水", message: "补水", fixedTime: "24:61", enabled: true },
        new Date("2026-07-09T10:00:00.000Z"),
      ),
    ).toThrow("固定时间必须是合法的 HH:mm");
  });
});
