import { invoke } from "@tauri-apps/api/core";

const SHANGHAI_TIME_ZONE = "Asia/Shanghai";
const DAILY_TAKE = 100;
const DAY_MS = 24 * 60 * 60 * 1000;

export type AiNewsItem = {
  id: string;
  source: string;
  title: string;
  summary: string;
  permalink: string;
  publishedAt: string;
  score: number | null;
};

export type AiHotTopic = {
  id: string;
  source: string;
  title: string;
  summary: string | null;
  permalink: string;
  publishedAt: string | null;
  sourceCount: number;
};

export type DailyNewsGroup = {
  label: "今天" | "昨天";
  dateKey: string;
  items: AiNewsItem[];
};

export type DailyNewsResult = {
  todayKey: string;
  yesterdayKey: string;
  groups: DailyNewsGroup[];
  topScoredIds: Set<string>;
};

export type AiHotTransport = {
  fetchSelectedItems(input: { since: string; take: number }): Promise<unknown>;
  fetchHotTopics(): Promise<unknown>;
};

export const tauriAiHotTransport: AiHotTransport = {
  async fetchSelectedItems(input) {
    const raw = await invoke<string>("fetch_aihot_selected_items", input);
    return JSON.parse(raw) as unknown;
  },
  async fetchHotTopics() {
    const raw = await invoke<string>("fetch_aihot_hot_topics");
    return JSON.parse(raw) as unknown;
  },
};

export async function openAiHotUrl(url: string): Promise<void> {
  await invoke("open_aihot_url", { url });
}

export type FetchDailyNewsOptions = {
  now?: Date;
  transport?: AiHotTransport;
};

export type FetchHotTopicsOptions = {
  transport?: AiHotTransport;
};

const shanghaiFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: SHANGHAI_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function getShanghaiDateKey(date: Date): string {
  const parts = shanghaiFormatter.formatToParts(date);
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;

  if (!year || !month || !day) {
    throw new Error("无法生成北京时间日期键");
  }

  return `${year}-${month}-${day}`;
}

function shanghaiDateKeyToUtcMs(dateKey: string): number {
  const [year, month, day] = dateKey.split("-").map(Number);
  return Date.UTC(year, month - 1, day) - 8 * 60 * 60 * 1000;
}

function getDailyWindow(now: Date) {
  const todayKey = getShanghaiDateKey(now);
  const todayStartUtcMs = shanghaiDateKeyToUtcMs(todayKey);
  const yesterdayStartUtcMs = todayStartUtcMs - DAY_MS;
  const yesterdayKey = getShanghaiDateKey(new Date(yesterdayStartUtcMs + 12 * 60 * 60 * 1000));

  return {
    todayKey,
    yesterdayKey,
    since: new Date(yesterdayStartUtcMs).toISOString(),
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function readString(record: Record<string, unknown>, key: string): string | null {
  const value = record[key];
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

function readOptionalString(record: Record<string, unknown>, key: string): string | null {
  const value = record[key];
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

function readFiniteNumber(record: Record<string, unknown>, key: string): number | null {
  const value = record[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function readItems(payload: unknown): unknown[] {
  const items = asRecord(payload).items;
  if (!Array.isArray(items)) {
    throw new Error("AIHot 响应缺少 items 数组");
  }
  return items;
}

function isValidAiHotTimestamp(value: string): boolean {
  const date = new Date(value);
  return !Number.isNaN(date.getTime()) && date.toISOString() === value;
}

function isAiHotPermalink(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "aihot.virxact.com";
  } catch {
    return false;
  }
}

function decodeNewsItems(payload: unknown): AiNewsItem[] {
  return readItems(payload).flatMap((entry) => {
    const record = asRecord(entry);
    const title = readString(record, "title");
    const source = readString(record, "source");
    const permalink = readString(record, "permalink");
    const publishedAt = readString(record, "publishedAt");

    if (!title || !source || !permalink || !publishedAt || !isAiHotPermalink(permalink)) {
      return [];
    }

    if (!isValidAiHotTimestamp(publishedAt)) {
      return [];
    }

    return [{
      id: readString(record, "id") ?? permalink,
      source,
      title,
      summary: readOptionalString(record, "summary") ?? "",
      permalink,
      publishedAt,
      score: readFiniteNumber(record, "score"),
    }];
  });
}

function decodeHotTopics(payload: unknown): AiHotTopic[] {
  return readItems(payload).flatMap((entry) => {
    const record = asRecord(entry);
    const title = readString(record, "title");
    const source = readString(record, "source");
    const permalink = readString(record, "permalink");

    if (!title || !source || !permalink || !isAiHotPermalink(permalink)) {
      return [];
    }

    return [{
      id: readString(record, "id") ?? permalink,
      source,
      title,
      summary: readOptionalString(record, "summary"),
      permalink,
      publishedAt: readOptionalString(record, "publishedAt"),
      sourceCount: readFiniteNumber(record, "sourceCount") ?? 0,
    }];
  });
}

export function getTopScoredIds(items: Array<Pick<AiNewsItem, "id" | "score">>): Set<string> {
  return new Set(
    items
      .map((item, index) => ({ ...item, index }))
      .filter((item) => item.score !== null && Number.isFinite(item.score))
      .sort((left, right) => {
        const scoreDelta = (right.score ?? 0) - (left.score ?? 0);
        return scoreDelta === 0 ? left.index - right.index : scoreDelta;
      })
      .slice(0, 2)
      .map((item) => item.id),
  );
}

export async function fetchDailyNews(options: FetchDailyNewsOptions = {}): Promise<DailyNewsResult> {
  const transport = options.transport ?? tauriAiHotTransport;
  const { todayKey, yesterdayKey, since } = getDailyWindow(options.now ?? new Date());
  const payload = await transport.fetchSelectedItems({ since, take: DAILY_TAKE });
  const items = decodeNewsItems(payload);
  const todayItems = items
    .filter((item) => getShanghaiDateKey(new Date(item.publishedAt)) === todayKey)
    .sort((left, right) => new Date(right.publishedAt).getTime() - new Date(left.publishedAt).getTime());
  const yesterdayItems = items
    .filter((item) => getShanghaiDateKey(new Date(item.publishedAt)) === yesterdayKey)
    .sort((left, right) => new Date(right.publishedAt).getTime() - new Date(left.publishedAt).getTime());
  const orderedItems = [...todayItems, ...yesterdayItems];

  return {
    todayKey,
    yesterdayKey,
    groups: [
      { label: "今天", dateKey: todayKey, items: todayItems },
      { label: "昨天", dateKey: yesterdayKey, items: yesterdayItems },
    ],
    topScoredIds: getTopScoredIds(orderedItems),
  };
}

export async function fetchHotTopics(options: FetchHotTopicsOptions = {}): Promise<AiHotTopic[]> {
  const transport = options.transport ?? tauriAiHotTransport;
  return decodeHotTopics(await transport.fetchHotTopics());
}
