import { invoke } from "@tauri-apps/api/core";

export const DEEPSEEK_MODEL_LABEL = "DeepSeek V4";
export const NO_SUMMARY = "暂无简介";

const GITHUB_ORIGIN = "https://github.com";
const SHANGHAI_TIME_ZONE = "Asia/Shanghai";
const MAX_SUMMARY_CHARS = 150;
const MAX_README_CHARS = 6000;
const MIN_CHINESE_CONTENT_RATIO = 0.2;

export type GithubTrendingPeriod = "weekly" | "monthly";

export type GithubTrendingItem = {
  fullName: string;
  owner: string;
  repository: string;
  url: string;
  periodStars: number;
  summary: string;
};

export type GithubTrendingSnapshot = {
  dateKey: string;
  weekly: GithubTrendingItem[];
  monthly: GithubTrendingItem[];
};

export type GithubTrendingConfig = {
  apiKey: string;
  cache: GithubTrendingSnapshot | null;
};

export type GithubSummarySourceKind = "trending-description" | "readme";

export type GithubSummaryInput = {
  id: string;
  sourceKind: GithubSummarySourceKind;
  text: string;
};

export type GithubTrendingTransport = {
  fetchTrending(period: GithubTrendingPeriod): Promise<string>;
  fetchReadme(owner: string, repository: string): Promise<string | null>;
  translateSummaries(apiKey: string, items: GithubSummaryInput[]): Promise<unknown>;
  openRepository(url: string): Promise<void>;
};

type GithubTrendingSourceItem = Omit<GithubTrendingItem, "summary"> & {
  sourceDescription: string | null;
};

export const tauriGithubTrendingTransport: GithubTrendingTransport = {
  fetchTrending(period) {
    return invoke<string>("fetch_github_trending", { period });
  },
  fetchReadme(owner, repository) {
    return invoke<string | null>("fetch_github_readme", { owner, repository });
  },
  async translateSummaries(apiKey, items) {
    const content = await invoke<string>("translate_github_summaries", { apiKey, items });
    try {
      return JSON.parse(content) as unknown;
    } catch {
      throw new Error("DeepSeek 响应无法解析");
    }
  },
  async openRepository(url) {
    await invoke("open_github_repository_url", { url });
  },
};

function normalizeText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function takeCharacters(value: string, limit: number): string {
  return Array.from(normalizeText(value)).slice(0, limit).join("");
}

function isChineseSummary(value: string): boolean {
  const contentCharacters = Array.from(value)
    .filter((character) => /[\p{L}\p{N}]/u.test(character));
  const chineseCharacters = contentCharacters
    .filter((character) => /[\u3400-\u9fff]/u.test(character));
  return chineseCharacters.length > 0
    && chineseCharacters.length / contentCharacters.length >= MIN_CHINESE_CONTENT_RATIO;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isOwner(value: string): boolean {
  return value.length > 0 && /^[A-Za-z0-9-]+$/.test(value);
}

function isRepository(value: string): boolean {
  return value.length > 0 && /^[A-Za-z0-9._-]+$/.test(value);
}

function repositoryCoordinates(value: string): {
  owner: string;
  repository: string;
  url: string;
} | null {
  let url: URL;
  try {
    url = new URL(value, GITHUB_ORIGIN);
  } catch {
    return null;
  }

  const pathParts = url.pathname.split("/");
  if (
    url.protocol !== "https:" ||
    url.hostname !== "github.com" ||
    url.port !== "" ||
    url.username !== "" ||
    url.password !== "" ||
    url.search !== "" ||
    url.hash !== "" ||
    pathParts.length !== 3 ||
    pathParts[0] !== "" ||
    !isOwner(pathParts[1]) ||
    !isRepository(pathParts[2])
  ) {
    return null;
  }

  const owner = pathParts[1];
  const repository = pathParts[2];
  return { owner, repository, url: `${GITHUB_ORIGIN}/${owner}/${repository}` };
}

export function parseGithubTrendingHtml(
  html: string,
  period: GithubTrendingPeriod,
): GithubTrendingSourceItem[] {
  const document = new DOMParser().parseFromString(html, "text/html");
  const articles = Array.from(document.querySelectorAll("article.Box-row"));
  if (articles.length === 0) {
    if (document.querySelector(".blankslate")) {
      return [];
    }
    throw new Error("GitHub Trending 页面结构无效");
  }

  const suffix = period === "weekly" ? "week" : "month";
  const starPattern = new RegExp("([\\d,]+)\\s+stars?\\s+this\\s+" + suffix, "i");

  return articles.map((article) => {
    const href = article.querySelector<HTMLAnchorElement>("h2 a[href]")?.getAttribute("href");
    const coordinates = href ? repositoryCoordinates(href) : null;
    const starMatch = article.textContent?.match(starPattern);
    const periodStars = starMatch ? Number(starMatch[1].replace(/,/g, "")) : Number.NaN;
    if (!coordinates || !Number.isSafeInteger(periodStars) || periodStars < 0) {
      throw new Error("GitHub Trending 条目不完整");
    }

    const description = article.querySelector("p.col-9")?.textContent ?? "";
    return {
      fullName: `${coordinates.owner}/${coordinates.repository}`,
      ...coordinates,
      periodStars,
      sourceDescription: normalizeText(description) || null,
    };
  });
}

export function prepareReadmeSource(raw: string): string {
  const withoutBlocks = raw
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/~~~[\s\S]*?~~~/g, " ");
  const withoutImages = withoutBlocks
    .split(/\r?\n/)
    .filter((line) => {
      const trimmed = line.trim();
      const markdownImage = /^(?:\[)?!\[[^\]]*\]\([^)]+\)(?:\]\([^)]+\))?$/.test(trimmed);
      return !markdownImage && !/^<img\b[^>]*>$/i.test(trimmed);
    })
    .join("\n");
  return takeCharacters(withoutImages, MAX_README_CHARS);
}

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

function isDateKey(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function decodeCachedItem(
  value: unknown,
  maxSummaryChars: number,
  requireChinese: boolean,
): GithubTrendingItem | null {
  if (!isRecord(value)) {
    return null;
  }
  const { fullName, owner, repository, url, periodStars, summary } = value;
  if (
    typeof fullName !== "string" ||
    typeof owner !== "string" ||
    typeof repository !== "string" ||
    typeof url !== "string" ||
    typeof summary !== "string" ||
    fullName !== `${owner}/${repository}` ||
    !isOwner(owner) ||
    !isRepository(repository) ||
    url !== `${GITHUB_ORIGIN}/${owner}/${repository}` ||
    !Number.isSafeInteger(periodStars) ||
    (periodStars as number) < 0 ||
    normalizeText(summary).length === 0 ||
    Array.from(summary).length > maxSummaryChars ||
    (requireChinese && !isChineseSummary(summary))
  ) {
    return null;
  }
  return { fullName, owner, repository, url, periodStars: periodStars as number, summary };
}

function decodeCachedItems(
  value: unknown,
  maxSummaryChars: number,
  requireChinese: boolean,
): GithubTrendingItem[] | null {
  if (!Array.isArray(value)) {
    return null;
  }
  const items = value.map((item) => decodeCachedItem(item, maxSummaryChars, requireChinese));
  return items.every((item): item is GithubTrendingItem => item !== null) ? items : null;
}

function decodeCache(
  value: unknown,
  maxSummaryChars: number,
  requireChinese: boolean,
): GithubTrendingSnapshot | null {
  if (!isRecord(value) || !isDateKey(value.dateKey)) {
    return null;
  }
  const weekly = decodeCachedItems(value.weekly, maxSummaryChars, requireChinese);
  const monthly = decodeCachedItems(value.monthly, maxSummaryChars, requireChinese);
  return weekly && monthly ? { dateKey: value.dateKey, weekly, monthly } : null;
}

export function decodeGithubTrendingConfig(value: unknown): GithubTrendingConfig {
  const record = isRecord(value) ? value : {};
  const apiKey = typeof record.apiKey === "string" ? record.apiKey : "";
  const hasApiKey = Boolean(apiKey.trim());
  return {
    apiKey,
    cache: decodeCache(
      record.cache,
      hasApiKey ? MAX_SUMMARY_CHARS : MAX_README_CHARS,
      hasApiKey,
    ),
  };
}

export type GithubTrendingPeriodResult =
  | { items: GithubTrendingItem[]; error: null }
  | { items: null; error: string };

export type GithubTrendingRefreshResult = {
  dateKey: string;
  weekly: GithubTrendingPeriodResult;
  monthly: GithubTrendingPeriodResult;
  cache: GithubTrendingSnapshot | null;
};

type GithubTrendingSourcePeriodResult =
  | { items: GithubTrendingSourceItem[]; error: null }
  | { items: null; error: string };

function toSourcePeriodResult(
  period: GithubTrendingPeriod,
  result: PromiseSettledResult<GithubTrendingSourceItem[]>,
): GithubTrendingSourcePeriodResult {
  return result.status === "fulfilled"
    ? { items: result.value, error: null }
    : { items: null, error: period === "weekly" ? "周榜加载失败" : "月榜加载失败" };
}

function readTranslations(
  payload: unknown,
  expectedIds: Set<string>,
): { summaries: Map<string, string>; complete: boolean } {
  const summaries = new Map<string, string>();
  if (!isRecord(payload) || !Array.isArray(payload.items)) {
    return { summaries, complete: false };
  }

  const responseIds = new Set<string>();
  let complete = true;
  for (const value of payload.items) {
    if (!isRecord(value) || typeof value.id !== "string" || typeof value.summary !== "string") {
      complete = false;
      continue;
    }
    if (!expectedIds.has(value.id) || responseIds.has(value.id)) {
      complete = false;
      summaries.delete(value.id);
      responseIds.add(value.id);
      continue;
    }

    responseIds.add(value.id);
    const summary = normalizeText(value.summary);
    if (
      !summary
      || Array.from(summary).length > MAX_SUMMARY_CHARS
      || !isChineseSummary(summary)
    ) {
      complete = false;
      continue;
    }
    summaries.set(value.id, summary);
  }

  for (const id of expectedIds) {
    if (!summaries.has(id)) {
      complete = false;
    }
  }
  return { summaries, complete };
}

function finalizePeriod(
  result: GithubTrendingSourcePeriodResult,
  summaries: Map<string, string>,
): GithubTrendingPeriodResult {
  if (result.items === null) {
    return result;
  }

  return {
    error: null,
    items: result.items.map(({ sourceDescription, ...item }) => {
      const summary = summaries.get(item.fullName) ?? sourceDescription ?? NO_SUMMARY;
      return { ...item, summary };
    }),
  };
}

export async function fetchGithubTrendingRefresh({
  apiKey,
  now,
  transport,
}: {
  apiKey: string;
  now: Date;
  transport: GithubTrendingTransport;
}): Promise<GithubTrendingRefreshResult> {
  const hasApiKey = Boolean(apiKey.trim());
  const [weeklySettled, monthlySettled] = await Promise.allSettled([
    transport.fetchTrending("weekly").then((html) => parseGithubTrendingHtml(html, "weekly")),
    transport.fetchTrending("monthly").then((html) => parseGithubTrendingHtml(html, "monthly")),
  ]);
  const weeklySource = toSourcePeriodResult("weekly", weeklySettled);
  const monthlySource = toSourcePeriodResult("monthly", monthlySettled);

  const occurrences = new Map<string, GithubTrendingSourceItem[]>();
  for (const period of [weeklySource, monthlySource]) {
    for (const item of period.items ?? []) {
      const values = occurrences.get(item.fullName) ?? [];
      values.push(item);
      occurrences.set(item.fullName, values);
    }
  }

  const readmeTargets = new Map<string, GithubTrendingSourceItem>();
  for (const period of [weeklySource, monthlySource]) {
    for (const item of period.items ?? []) {
      if (
        hasApiKey
        && (item.sourceDescription === null
          || Array.from(item.sourceDescription).length > MAX_SUMMARY_CHARS)
        && !readmeTargets.has(item.fullName)
      ) {
        readmeTargets.set(item.fullName, item);
      }
    }
  }

  const readmeEntries = Array.from(readmeTargets.entries());
  const readmeResults = await Promise.allSettled(
    readmeEntries.map(([, item]) => transport.fetchReadme(item.owner, item.repository)),
  );
  const readmes = new Map<string, string | null>();
  let readmeComplete = true;
  readmeResults.forEach((result, index) => {
    const fullName = readmeEntries[index][0];
    if (result.status === "rejected") {
      readmeComplete = false;
      readmes.set(fullName, null);
      return;
    }
    const prepared = result.value === null ? "" : prepareReadmeSource(result.value);
    readmes.set(fullName, prepared || null);
  });

  const sources = new Map<string, GithubSummaryInput>();
  for (const [fullName, items] of occurrences) {
    if (!hasApiKey) {
      continue;
    }
    const description = items.find((item) => item.sourceDescription !== null)?.sourceDescription;
    const readme = readmes.get(fullName);
    if (description && Array.from(description).length <= MAX_SUMMARY_CHARS) {
      sources.set(fullName, {
        id: fullName,
        sourceKind: "trending-description",
        text: description,
      });
      continue;
    }
    if (readme) {
      sources.set(fullName, { id: fullName, sourceKind: "readme", text: readme });
    } else if (description) {
      sources.set(fullName, {
        id: fullName,
        sourceKind: "trending-description",
        text: description,
      });
    }
  }

  let summaries = new Map<string, string>();
  let translationComplete = true;
  if (sources.size > 0) {
    try {
      const payload = await transport.translateSummaries(apiKey, Array.from(sources.values()));
      const result = readTranslations(payload, new Set(sources.keys()));
      summaries = result.summaries;
      translationComplete = result.complete;
    } catch {
      translationComplete = false;
    }
  }

  const weekly = finalizePeriod(weeklySource, summaries);
  const monthly = finalizePeriod(monthlySource, summaries);
  const dateKey = getShanghaiDateKey(now);
  const cache = weekly.items !== null
    && monthly.items !== null
    && readmeComplete
    && translationComplete
    ? { dateKey, weekly: weekly.items, monthly: monthly.items }
    : null;

  return { dateKey, weekly, monthly, cache };
}
