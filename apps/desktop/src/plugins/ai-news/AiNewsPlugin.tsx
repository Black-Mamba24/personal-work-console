import { useCallback, useEffect, useRef, useState } from "react";
import {
  fetchDailyNews,
  fetchHotTopics,
  openAiHotUrl,
  tauriAiHotTransport,
  type AiHotTopic,
  type AiHotTransport,
  type DailyNewsResult,
} from "./aiHotClient";

const DEFAULT_REFRESH_INTERVAL_MS = 300_000;
const HOT_PAGE_SIZE = 10;
const getCurrentTime = () => new Date();

type RemoteState<T> =
  | { status: "idle"; data: null; error: null; refreshing: false }
  | { status: "loading"; data: null; error: null; refreshing: false }
  | { status: "ready"; data: T; error: null; refreshing: boolean }
  | { status: "stale"; data: T; error: string; refreshing: false }
  | { status: "error"; data: null; error: string; refreshing: false };

type ActiveTab = "daily" | "hot";

type AiNewsPluginProps = {
  now?: () => Date;
  openLink?: (url: string) => Promise<void>;
  refreshIntervalMs?: number;
  transport?: AiHotTransport;
};

const initialState = { status: "idle", data: null, error: null, refreshing: false } as const;

function toLoadingState<T>(state: RemoteState<T>): RemoteState<T> {
  if (state.data !== null) {
    return { status: "ready", data: state.data, error: null, refreshing: true };
  }
  return { status: "loading", data: null, error: null, refreshing: false };
}

function toErrorState<T>(state: RemoteState<T>, error: unknown): RemoteState<T> {
  const message = error instanceof Error ? error.message : "未知错误";
  if (state.data) {
    return { status: "stale", data: state.data, error: message, refreshing: false };
  }
  return { status: "error", data: null, error: message, refreshing: false };
}

function formatShanghaiTime(value: string | null): string {
  if (!value) {
    return "";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }

  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function StateText<T>({ state }: { state: RemoteState<T> }) {
  if (state.status === "loading" || state.status === "idle") {
    return <p className="ai-news__state">正在加载 AI资讯...</p>;
  }
  if (state.status === "error") {
    return <p className="ai-news__state ai-news__state--error">AI资讯加载失败</p>;
  }
  if (state.status === "stale") {
    return <p className="ai-news__state ai-news__state--error">刷新失败，已保留上次结果</p>;
  }
  if (state.refreshing) {
    return <p className="ai-news__state">正在刷新 AI资讯...</p>;
  }
  return null;
}

export function AiNewsPlugin({
  now = getCurrentTime,
  openLink = openAiHotUrl,
  refreshIntervalMs = DEFAULT_REFRESH_INTERVAL_MS,
  transport = tauriAiHotTransport,
}: AiNewsPluginProps) {
  const [activeTab, setActiveTab] = useState<ActiveTab>("daily");
  const [dailyState, setDailyState] = useState<RemoteState<DailyNewsResult>>(initialState);
  const [hotState, setHotState] = useState<RemoteState<AiHotTopic[]>>(initialState);
  const [hotPage, setHotPage] = useState(1);
  const [linkError, setLinkError] = useState<string | null>(null);
  const mountedRef = useRef(false);
  const initialRefreshStartedRef = useRef(false);
  const dailyRequestRef = useRef(0);
  const hotRequestRef = useRef(0);

  const loadDaily = useCallback(async () => {
    const requestId = dailyRequestRef.current + 1;
    dailyRequestRef.current = requestId;
    setDailyState((current) => toLoadingState(current));
    try {
      const result = await fetchDailyNews({ now: now(), transport });
      if (mountedRef.current && requestId === dailyRequestRef.current) {
        setDailyState({ status: "ready", data: result, error: null, refreshing: false });
      }
    } catch (error) {
      if (mountedRef.current && requestId === dailyRequestRef.current) {
        setDailyState((current) => toErrorState(current, error));
      }
    }
  }, [now, transport]);

  const loadHot = useCallback(async () => {
    const requestId = hotRequestRef.current + 1;
    hotRequestRef.current = requestId;
    setHotState((current) => toLoadingState(current));
    try {
      const result = await fetchHotTopics({ transport });
      if (mountedRef.current && requestId === hotRequestRef.current) {
        setHotPage(1);
        setHotState({ status: "ready", data: result, error: null, refreshing: false });
      }
    } catch (error) {
      if (mountedRef.current && requestId === hotRequestRef.current) {
        setHotState((current) => toErrorState(current, error));
      }
    }
  }, [transport]);

  const refreshAll = useCallback(() => {
    void loadDaily();
    void loadHot();
  }, [loadDaily, loadHot]);

  useEffect(() => {
    mountedRef.current = true;
    if (!initialRefreshStartedRef.current) {
      initialRefreshStartedRef.current = true;
      refreshAll();
    }
    const timer = window.setInterval(refreshAll, refreshIntervalMs);

    return () => {
      mountedRef.current = false;
      window.clearInterval(timer);
    };
  }, [refreshAll, refreshIntervalMs]);

  const handleManualRefresh = () => {
    if (activeTab === "daily") {
      void loadDaily();
      return;
    }
    void loadHot();
  };

  const handleOpenLink = useCallback(async (url: string) => {
    setLinkError(null);
    try {
      await openLink(url);
    } catch {
      if (mountedRef.current) {
        setLinkError("无法打开链接");
      }
    }
  }, [openLink]);

  const hotItems = hotState.data ?? [];
  const totalHotPages = Math.max(1, Math.ceil(hotItems.length / HOT_PAGE_SIZE));
  const visibleHotItems = hotItems.slice((hotPage - 1) * HOT_PAGE_SIZE, hotPage * HOT_PAGE_SIZE);

  return (
    <section aria-label="AI资讯" className="ai-news">
      <div className="ai-news__toolbar">
        <div aria-label="AI资讯分类" className="ai-news__tabs" role="group">
          <button aria-pressed={activeTab === "daily"} onClick={() => setActiveTab("daily")} type="button">
            每日资讯
          </button>
          <button aria-pressed={activeTab === "hot"} onClick={() => setActiveTab("hot")} type="button">
            热点资讯
          </button>
        </div>
        <button className="ai-news__refresh" onClick={handleManualRefresh} type="button">
          刷新AI资讯
        </button>
      </div>
      {linkError ? <p className="ai-news__state ai-news__state--error">{linkError}</p> : null}

      {activeTab === "daily" ? (
        <DailyNewsView onOpenLink={handleOpenLink} state={dailyState} />
      ) : (
        <HotNewsView
          currentPage={hotPage}
          items={visibleHotItems}
          onNext={() => setHotPage((page) => Math.min(totalHotPages, page + 1))}
          onOpenLink={handleOpenLink}
          onPrevious={() => setHotPage((page) => Math.max(1, page - 1))}
          state={hotState}
          totalPages={totalHotPages}
        />
      )}
    </section>
  );
}

function LinkTitle({
  children,
  onOpenLink,
  url,
}: {
  children: React.ReactNode;
  onOpenLink: (url: string) => Promise<void>;
  url: string;
}) {
  return (
    <a
      href={url}
      onClick={(event) => {
        event.preventDefault();
        void onOpenLink(url);
      }}
      rel="noreferrer"
      target="_blank"
    >
      {children}
    </a>
  );
}

function DailyNewsView({
  onOpenLink,
  state,
}: {
  onOpenLink: (url: string) => Promise<void>;
  state: RemoteState<DailyNewsResult>;
}) {
  return (
    <div className="ai-news__content">
      <StateText state={state} />
      {state.data?.groups.map((group) => (
        <section className="ai-news__group" key={group.dateKey}>
          <h4>{group.label}</h4>
          {group.items.length === 0 ? (
            <p className="ai-news__empty">暂无资讯</p>
          ) : (
            <ul className="ai-news__list">
              {group.items.map((item) => (
                <li className="ai-news__item" key={item.id}>
                  <p className="ai-news__meta">{item.source} · {formatShanghaiTime(item.publishedAt)}</p>
                  <LinkTitle onOpenLink={onOpenLink} url={item.permalink}>
                    {state.data.topScoredIds.has(item.id) ? <strong>{item.title}</strong> : item.title}
                  </LinkTitle>
                  {item.summary ? <p className="ai-news__summary">{item.summary}</p> : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}

function HotNewsView({
  currentPage,
  items,
  onNext,
  onOpenLink,
  onPrevious,
  state,
  totalPages,
}: {
  currentPage: number;
  items: AiHotTopic[];
  onNext: () => void;
  onOpenLink: (url: string) => Promise<void>;
  onPrevious: () => void;
  state: RemoteState<AiHotTopic[]>;
  totalPages: number;
}) {
  return (
    <div className="ai-news__content">
      <StateText state={state} />
      {state.data && items.length === 0 ? <p className="ai-news__empty">暂无资讯</p> : null}
      {items.length > 0 ? (
        <ul className="ai-news__list">
          {items.map((item) => {
            const publishedAt = formatShanghaiTime(item.publishedAt);
            return (
              <li className="ai-news__item" key={item.id}>
                <p className="ai-news__meta">
                  {item.source}
                  {publishedAt ? ` · ${publishedAt}` : ""}
                  {` · ${item.sourceCount} 个来源`}
                </p>
                <LinkTitle onOpenLink={onOpenLink} url={item.permalink}>{item.title}</LinkTitle>
                {item.summary ? <p className="ai-news__summary">{item.summary}</p> : null}
              </li>
            );
          })}
        </ul>
      ) : null}
      {state.data && state.data.length > HOT_PAGE_SIZE ? (
        <nav aria-label="热点资讯分页" className="ai-news__pagination">
          <button disabled={currentPage === 1} onClick={onPrevious} type="button">上一页</button>
          <span>第 {currentPage} / {totalPages} 页</span>
          <button disabled={currentPage === totalPages} onClick={onNext} type="button">下一页</button>
        </nav>
      ) : null}
    </div>
  );
}
