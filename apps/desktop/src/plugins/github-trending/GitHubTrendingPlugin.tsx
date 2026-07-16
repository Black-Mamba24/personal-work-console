import { ArrowLeft, Save, Star } from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent as ReactMouseEvent,
} from "react";
import {
  DEEPSEEK_MODEL_LABEL,
  decodeGithubTrendingConfig,
  fetchGithubTrendingRefresh,
  getShanghaiDateKey,
  tauriGithubTrendingTransport,
  type GithubTrendingConfig,
  type GithubTrendingItem,
  type GithubTrendingPeriod,
  type GithubTrendingPeriodResult,
  type GithubTrendingTransport,
} from "./githubTrendingClient";

type GitHubTrendingPluginProps = {
  config: Record<string, unknown>;
  onConfigChange: (config: GithubTrendingConfig) => void;
  onSettingsClose: () => void;
  settingsOpen: boolean;
  now?: () => Date;
  transport?: GithubTrendingTransport;
};

type PeriodRemoteState = {
  status: "loading" | "ready" | "stale" | "error";
  items: GithubTrendingItem[] | null;
};

const getCurrentTime = () => new Date();
const starFormatter = new Intl.NumberFormat("en-US");

function initialRemoteState(
  config: GithubTrendingConfig,
  period: GithubTrendingPeriod,
  todayKey: string,
): PeriodRemoteState {
  const items = config.cache?.[period] ?? null;
  if (items !== null) {
    const current = config.cache?.dateKey === todayKey;
    return { status: current ? "ready" : "stale", items };
  }
  return { status: "loading", items: null };
}

function applyPeriodResult(
  current: PeriodRemoteState,
  result: GithubTrendingPeriodResult,
): PeriodRemoteState {
  if (result.items !== null) {
    return { status: "ready", items: result.items };
  }
  return current.items === null
    ? { status: "error", items: null }
    : { status: "stale", items: current.items };
}

function TrendingPeriodContent({
  onOpenRepository,
  period,
  state,
}: {
  onOpenRepository: (event: ReactMouseEvent<HTMLAnchorElement>, url: string) => void;
  period: GithubTrendingPeriod;
  state: PeriodRemoteState;
}) {
  if (state.items === null) {
    if (state.status === "loading") {
      return <p className="github-trending__status">正在加载 GitHub趋势...</p>;
    }
    return <p className="github-trending__status">GitHub趋势加载失败</p>;
  }

  return (
    <div className="github-trending__results">
      {state.status === "stale" ? (
        <p className="github-trending__notice">更新失败，已显示上次结果</p>
      ) : null}
      {state.items.length === 0 ? (
        <p className="github-trending__status">暂无趋势项目</p>
      ) : (
        <ol className="github-trending__list">
          {state.items.map((item) => (
            <li className="github-trending__item" key={item.fullName}>
              <a
                className="github-trending__repository"
                href={item.url}
                onClick={(event) => onOpenRepository(event, item.url)}
                rel="noreferrer"
                target="_blank"
              >
                {item.fullName}
              </a>
              <span className="github-trending__stars">
                <Star aria-hidden="true" size={14} />
                {period === "weekly" ? "本周" : "本月"}新增 {starFormatter.format(item.periodStars)} stars
              </span>
              <p className="github-trending__summary">{item.summary}</p>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

export function GitHubTrendingPlugin({
  config,
  onConfigChange,
  onSettingsClose,
  settingsOpen,
  now = getCurrentTime,
  transport = tauriGithubTrendingTransport,
}: GitHubTrendingPluginProps) {
  const initialConfig = decodeGithubTrendingConfig(config);
  const initialTodayKey = getShanghaiDateKey(now());
  const configRef = useRef(initialConfig);
  const onConfigChangeRef = useRef(onConfigChange);
  const mountedRef = useRef(false);
  const requestSequenceRef = useRef(0);
  const inFlightRef = useRef<{ key: string; promise: Promise<void> } | null>(null);
  const previousSettingsOpenRef = useRef(false);
  const settingsOpenRef = useRef(settingsOpen);
  const [activePeriod, setActivePeriod] = useState<GithubTrendingPeriod>("weekly");
  const [weekly, setWeekly] = useState<PeriodRemoteState>(() =>
    initialRemoteState(initialConfig, "weekly", initialTodayKey));
  const [monthly, setMonthly] = useState<PeriodRemoteState>(() =>
    initialRemoteState(initialConfig, "monthly", initialTodayKey));
  const [draftApiKey, setDraftApiKey] = useState(initialConfig.apiKey);
  const [linkError, setLinkError] = useState<string | null>(null);

  useEffect(() => {
    configRef.current = decodeGithubTrendingConfig(config);
  }, [config]);

  useEffect(() => {
    onConfigChangeRef.current = onConfigChange;
  }, [onConfigChange]);

  useEffect(() => {
    settingsOpenRef.current = settingsOpen;
    if (settingsOpen && !previousSettingsOpenRef.current) {
      setDraftApiKey(configRef.current.apiKey);
    }
    previousSettingsOpenRef.current = settingsOpen;
  }, [settingsOpen]);

  const maybeRefresh = useCallback((): Promise<void> => {
    const current = configRef.current;
    const todayKey = getShanghaiDateKey(now());
    if (
      settingsOpenRef.current ||
      current.cache?.dateKey === todayKey
    ) {
      return Promise.resolve();
    }
    if (inFlightRef.current?.key === current.apiKey) {
      return inFlightRef.current.promise;
    }

    const apiKey = current.apiKey;
    const requestSequence = requestSequenceRef.current + 1;
    requestSequenceRef.current = requestSequence;
    setWeekly((state) => state.items === null ? { status: "loading", items: null } : state);
    setMonthly((state) => state.items === null ? { status: "loading", items: null } : state);

    const promise = fetchGithubTrendingRefresh({ apiKey, now: now(), transport })
      .then((result) => {
        if (
          !mountedRef.current ||
          requestSequenceRef.current !== requestSequence ||
          configRef.current.apiKey !== apiKey
        ) {
          return;
        }
        setWeekly((state) => applyPeriodResult(state, result.weekly));
        setMonthly((state) => applyPeriodResult(state, result.monthly));
        if (result.cache !== null) {
          const nextConfig = { apiKey, cache: result.cache };
          configRef.current = nextConfig;
          onConfigChangeRef.current(nextConfig);
        }
      })
      .catch(() => {
        if (
          !mountedRef.current ||
          requestSequenceRef.current !== requestSequence ||
          configRef.current.apiKey !== apiKey
        ) {
          return;
        }
        setWeekly((state) => applyPeriodResult(state, { items: null, error: "周榜加载失败" }));
        setMonthly((state) => applyPeriodResult(state, { items: null, error: "月榜加载失败" }));
      });
    const inFlight = { key: apiKey, promise };
    inFlightRef.current = inFlight;
    void promise.finally(() => {
      if (inFlightRef.current === inFlight) {
        inFlightRef.current = null;
      }
    });
    return promise;
  }, [now, transport]);

  useEffect(() => {
    mountedRef.current = true;
    void maybeRefresh();

    const handleActivation = () => {
      if (document.visibilityState === "visible" && document.hasFocus()) {
        void maybeRefresh();
      }
    };
    window.addEventListener("focus", handleActivation);
    document.addEventListener("visibilitychange", handleActivation);
    return () => {
      mountedRef.current = false;
      window.removeEventListener("focus", handleActivation);
      document.removeEventListener("visibilitychange", handleActivation);
    };
  }, [maybeRefresh]);

  function handleOpenRepository(event: ReactMouseEvent<HTMLAnchorElement>, url: string) {
    event.preventDefault();
    setLinkError(null);
    void transport.openRepository(url).catch(() => {
      if (mountedRef.current) {
        setLinkError("打开 GitHub 仓库失败");
      }
    });
  }

  function handleSettingsBack() {
    setDraftApiKey(configRef.current.apiKey);
    onSettingsClose();
  }

  function handleSettingsSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const currentConfig = configRef.current;
    const apiKey = draftApiKey.trim();
    const apiKeyChanged = currentConfig.apiKey.trim() !== apiKey;
    const nextConfig = {
      apiKey,
      cache: apiKeyChanged ? null : currentConfig.cache,
    };
    configRef.current = nextConfig;
    onConfigChangeRef.current(nextConfig);
    settingsOpenRef.current = false;
    onSettingsClose();
    void maybeRefresh();
  }

  if (settingsOpen) {
    return (
      <form
        className="github-trending github-trending--settings"
        data-testid="github-trending-plugin"
        onSubmit={handleSettingsSubmit}
      >
        <div className="github-trending__settings-header">
          <button
            aria-label="返回榜单"
            className="icon-button"
            onClick={handleSettingsBack}
            title="返回榜单"
            type="button"
          >
            <ArrowLeft aria-hidden="true" size={16} />
          </button>
          <h3>设置</h3>
        </div>
        <div className="github-trending__model-row">
          <span>模型</span>
          <strong>{DEEPSEEK_MODEL_LABEL}</strong>
        </div>
        <div className="github-trending__field">
          <label htmlFor="github-trending-api-key">DeepSeek API Key（可选）</label>
          <small className="github-trending__mode-hint">
            配置后生成中文简介；不配置则显示 GitHub 原文。
          </small>
          <input
            autoComplete="off"
            id="github-trending-api-key"
            onChange={(event) => setDraftApiKey(event.target.value)}
            type="password"
            value={draftApiKey}
          />
          <small aria-live="polite" className="github-trending__key-length">
            已输入 {Array.from(draftApiKey).length} 个字符
          </small>
        </div>
        <button className="primary-button github-trending__save" type="submit">
          <Save aria-hidden="true" size={15} />
          保存
        </button>
      </form>
    );
  }

  const activeState = activePeriod === "weekly" ? weekly : monthly;
  return (
    <div className="github-trending" data-testid="github-trending-plugin">
      <div className="github-trending__toolbar">
        <div aria-label="GitHub趋势榜单" className="github-trending__segmented">
          <button
            aria-pressed={activePeriod === "weekly"}
            className={`github-trending__segment ${
              activePeriod === "weekly" ? "github-trending__segment--active" : ""
            }`}
            onClick={() => setActivePeriod("weekly")}
            type="button"
          >
            周榜
          </button>
          <button
            aria-pressed={activePeriod === "monthly"}
            className={`github-trending__segment ${
              activePeriod === "monthly" ? "github-trending__segment--active" : ""
            }`}
            onClick={() => setActivePeriod("monthly")}
            type="button"
          >
            月榜
          </button>
        </div>
      </div>
      {linkError ? <p className="github-trending__notice">{linkError}</p> : null}
      <TrendingPeriodContent
        onOpenRepository={handleOpenRepository}
        period={activePeriod}
        state={activeState}
      />
    </div>
  );
}
