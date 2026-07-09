import React, { useMemo, useState } from "react";
import {
  Activity,
  Bell,
  Bot,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  CircleGauge,
  Code2,
  Command,
  Download,
  Grip,
  KeyRound,
  Layers3,
  Library,
  LockKeyhole,
  MessageSquareText,
  Newspaper,
  PanelRightOpen,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Target,
  TimerReset,
  Trash2,
  WandSparkles,
  X
} from "lucide-react";

const plugins = [
  {
    id: "tasks",
    name: "今日任务",
    category: "工作主线",
    icon: CheckCircle2,
    accent: "green",
    needsModel: false,
    packageName: "tasks-core.pwc-plugin",
    description: "聚合今日任务、阻塞项和下一步动作。"
  },
  {
    id: "calendar",
    name: "日程",
    category: "时间",
    icon: CalendarDays,
    accent: "blue",
    needsModel: false,
    packageName: "calendar-lite.pwc-plugin",
    description: "查看会议、空闲时间和会前提醒。"
  },
  {
    id: "okr",
    name: "OKR 进展",
    category: "长期目标",
    icon: Target,
    accent: "orange",
    needsModel: false,
    packageName: "okr-track.pwc-plugin",
    description: "把长期目标和每天的推进动作挂起来。"
  },
  {
    id: "prompt",
    name: "提示词结构化优化器",
    category: "AI 工具",
    icon: WandSparkles,
    accent: "violet",
    needsModel: true,
    defaultProfile: "OpenAI 工作模型",
    packageName: "prompt-optimizer.pwc-plugin",
    description: "把模糊输入改写为结构化、无歧义的提示词。"
  },
  {
    id: "news",
    name: "AI 新闻筛选",
    category: "信息过滤",
    icon: Newspaper,
    accent: "cyan",
    needsModel: true,
    defaultProfile: "DeepSeek 新闻筛选",
    packageName: "ai-news-filter.pwc-plugin",
    description: "抓取新闻并按你的关注方向做筛选摘要。"
  },
  {
    id: "jsonyaml",
    name: "JSON / YAML",
    category: "开发工具",
    icon: Code2,
    accent: "gray",
    needsModel: false,
    packageName: "json-yaml-toolkit.pwc-plugin",
    description: "格式化、转换和校验结构化文本。"
  },
  {
    id: "health",
    name: "健康提醒",
    category: "节奏",
    icon: TimerReset,
    accent: "red",
    needsModel: false,
    packageName: "focus-health.pwc-plugin",
    description: "45 分钟专注后提醒站起、喝水、休息。"
  },
  {
    id: "decision",
    name: "决策 Skill",
    category: "AI 工具",
    icon: Bot,
    accent: "indigo",
    needsModel: true,
    defaultProfile: "OpenAI 工作模型",
    packageName: "decision-skills.pwc-plugin",
    description: "用工程、产品、管理等思维框架辅助决策。"
  },
  {
    id: "messages",
    name: "消息摘要",
    category: "协同",
    icon: MessageSquareText,
    accent: "teal",
    needsModel: true,
    defaultProfile: "DeepSeek 新闻筛选",
    packageName: "im-digest.pwc-plugin",
    description: "把未读消息压缩成需要处理的行动项。"
  },
  {
    id: "stats",
    name: "工作统计",
    category: "复盘",
    icon: CircleGauge,
    accent: "lime",
    needsModel: false,
    packageName: "work-metrics.pwc-plugin",
    description: "统计代码、消息、会议和专注时间。"
  },
  {
    id: "local-cli",
    name: "本地 CLI 启动器",
    category: "本地插件",
    icon: Command,
    accent: "amber",
    needsModel: false,
    packageName: "local-cli-launcher.pwc-plugin",
    description: "模拟用户复制进 plugins 目录的第 11 个插件。"
  }
];

const initialInstances = [
  { instanceId: "tasks-main", pluginId: "tasks", size: "large" },
  { instanceId: "calendar-main", pluginId: "calendar", size: "medium" },
  { instanceId: "okr-main", pluginId: "okr", size: "medium" },
  { instanceId: "prompt-main", pluginId: "prompt", size: "wide", profile: "OpenAI 工作模型" },
  { instanceId: "news-main", pluginId: "news", size: "medium", profile: "DeepSeek 新闻筛选" },
  { instanceId: "health-main", pluginId: "health", size: "small" },
  { instanceId: "jsonyaml-main", pluginId: "jsonyaml", size: "small" },
  { instanceId: "decision-main", pluginId: "decision", size: "medium", profile: "OpenAI 工作模型" }
];

const modelProfiles = [
  { name: "OpenAI 工作模型", provider: "OpenAI", model: "gpt-4.1", secret: "openai_work_key" },
  { name: "DeepSeek 新闻筛选", provider: "DeepSeek", model: "deepseek-v4", secret: "deepseek_news_key" },
  { name: "本地 Ollama", provider: "Ollama", model: "qwen3-local", secret: "无需密钥" }
];
const secrets = [
  { id: "openai_work_key", name: "OpenAI 工作 Key", scope: "prompt, decision", status: "Keychain" },
  { id: "deepseek_news_key", name: "DeepSeek 新闻 Key", scope: "news, messages", status: "Keychain" },
  { id: "feishu_token", name: "飞书 Token", scope: "calendar", status: "Keychain" }
];

function App() {
  const [instances, setInstances] = useState(initialInstances);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [securityOpen, setSecurityOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [configuring, setConfiguring] = useState(null);
  const [floatingOpen, setFloatingOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");

  const activePluginIds = useMemo(() => new Set(instances.map((item) => item.pluginId)), [instances]);
  const filteredPlugins = plugins.filter((plugin) =>
    `${plugin.name}${plugin.category}${plugin.description}`.toLowerCase().includes(searchTerm.toLowerCase())
  );

  function addPlugin(plugin) {
    const nextNumber = instances.filter((item) => item.pluginId === plugin.id).length + 1;
    setInstances((current) => [
      ...current,
      {
        instanceId: `${plugin.id}-${Date.now()}`,
        pluginId: plugin.id,
        size: plugin.id === "local-cli" ? "medium" : plugin.needsModel ? "wide" : "small",
        profile: plugin.defaultProfile,
        label: nextNumber > 1 ? `${plugin.name} ${nextNumber}` : undefined
      }
    ]);
  }

  function removeInstance(instanceId) {
    setInstances((current) => current.filter((item) => item.instanceId !== instanceId));
  }

  function resizeInstance(instanceId) {
    const order = ["small", "medium", "wide", "large"];
    setInstances((current) =>
      current.map((item) =>
        item.instanceId === instanceId
          ? { ...item, size: order[(order.indexOf(item.size) + 1) % order.length] }
          : item
      )
    );
  }

  function moveInstance(instanceId, direction) {
    setInstances((current) => {
      const index = current.findIndex((item) => item.instanceId === instanceId);
      const nextIndex = index + direction;
      if (index < 0 || nextIndex < 0 || nextIndex >= current.length) return current;
      const copy = [...current];
      [copy[index], copy[nextIndex]] = [copy[nextIndex], copy[index]];
      return copy;
    });
  }

  return (
    <div className="app-shell">
      <main className="main-stage">
        <header className="topbar">
          <div className="topbar-title">
            <div className="brand-mark"><Layers3 size={22} /></div>
            <div>
              <p className="eyebrow">桌面客户端原型 / 浏览器预览</p>
              <h1>个人工作台</h1>
            </div>
          </div>
          <div className="topbar-actions">
            <button className="ghost-button">
              <RefreshCw size={17} />
              扫描插件目录
            </button>
            <button className="primary-button" onClick={() => setDrawerOpen(true)}>
              <Library size={17} />
              打开插件库
            </button>
            <button className="icon-button toolbar-icon" onClick={() => setSettingsOpen(true)} aria-label="打开设置">
              <Settings2 size={18} />
            </button>
          </div>
        </header>

        <section className="status-strip" aria-label="工作台状态">
          <StatusPill icon={Activity} label="工作台模块" value={`${instances.length} 个`} />
          <StatusPill icon={Download} label="复制安装" value="local-cli-launcher.pwc-plugin" />
          <StatusPill icon={KeyRound} label="模型绑定" value="插件实例级" />
          <StatusPill icon={Bell} label="悬浮入口" value="已启用" />
        </section>

        <section className="workbench-grid" aria-label="自由工作台">
          {instances.map((instance) => {
            const plugin = plugins.find((item) => item.id === instance.pluginId);
            return (
              <PluginCard
                key={instance.instanceId}
                instance={instance}
                plugin={plugin}
                onRemove={() => removeInstance(instance.instanceId)}
                onResize={() => resizeInstance(instance.instanceId)}
                onMoveUp={() => moveInstance(instance.instanceId, -1)}
                onMoveDown={() => moveInstance(instance.instanceId, 1)}
                onConfigure={() => setConfiguring(instance)}
              />
            );
          })}
        </section>
      </main>

      {drawerOpen && <button className="drawer-scrim" onClick={() => setDrawerOpen(false)} aria-label="关闭插件库遮罩" />}
      <aside className={`plugin-drawer ${drawerOpen ? "open" : ""}`} aria-label="插件库">
        <div className="drawer-header">
          <div>
            <p className="eyebrow">插件库</p>
            <h2>可复制的软件包</h2>
          </div>
          <button className="icon-button" onClick={() => setDrawerOpen(false)} aria-label="关闭插件库">
            <X size={18} />
          </button>
        </div>
        <label className="search-box">
          <Search size={16} />
          <input
            placeholder="搜索插件、能力或分类"
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
          />
        </label>
        <div className="package-drop">
          <Download size={18} />
          <span>把 .pwc-plugin 拖到这里，或复制到 plugins 目录</span>
        </div>
        <div className="plugin-list">
          {filteredPlugins.map((plugin) => (
            <PluginLibraryItem
              key={plugin.id}
              plugin={plugin}
              added={activePluginIds.has(plugin.id)}
              onAdd={() => addPlugin(plugin)}
            />
          ))}
        </div>
      </aside>

      {securityOpen && <SecurityModal onClose={() => setSecurityOpen(false)} />}
      {settingsOpen && (
        <SettingsModal
          onClose={() => setSettingsOpen(false)}
          onOpenSecurity={() => {
            setSettingsOpen(false);
            setSecurityOpen(true);
          }}
          onOpenPlugins={() => {
            setSettingsOpen(false);
            setDrawerOpen(true);
          }}
        />
      )}
      {configuring && (
        <ConfigModal
          instance={configuring}
          plugin={plugins.find((item) => item.id === configuring.pluginId)}
          onClose={() => setConfiguring(null)}
        />
      )}

      <div className="floating-zone">
        {floatingOpen && (
          <div className="quick-panel">
            <button><Sparkles size={16} />AI 快问</button>
            <button><Plus size={16} />新建任务</button>
            <button><Command size={16} />命令面板</button>
            <button onClick={() => setDrawerOpen(true)}><Library size={16} />插件库</button>
          </div>
        )}
        <button
          className="floating-ball"
          onClick={() => setFloatingOpen((current) => !current)}
          aria-label="打开快速入口"
        >
          <Bot size={24} />
        </button>
      </div>
    </div>
  );
}

function StatusPill({ icon: Icon, label, value }) {
  return (
    <div className="status-pill">
      <Icon size={18} />
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function PluginCard({ instance, plugin, onRemove, onResize, onMoveUp, onMoveDown, onConfigure }) {
  const Icon = plugin.icon;
  return (
    <article className={`plugin-card ${instance.size} accent-${plugin.accent}`}>
      <header className="card-header">
        <div className="card-title">
          <span className="module-icon"><Icon size={18} /></span>
          <div>
            <strong>{instance.label || plugin.name}</strong>
            <span>{plugin.category}</span>
          </div>
        </div>
        <div className="card-tools">
          <button title="上移" onClick={onMoveUp}><Grip size={15} /></button>
          <button title="切换尺寸" onClick={onResize}><PanelRightOpen size={15} /></button>
          <button title="配置" onClick={onConfigure}><Settings2 size={15} /></button>
          <button title="移除" onClick={onRemove}><Trash2 size={15} /></button>
        </div>
      </header>
      <ModuleBody plugin={plugin} instance={instance} />
      <footer className="card-footer">
        <span>{plugin.packageName}</span>
        <button onClick={onMoveDown}>
          下移
          <ChevronDown size={14} />
        </button>
      </footer>
    </article>
  );
}

function ModuleBody({ plugin, instance }) {
  if (plugin.id === "tasks") {
    return (
      <div className="task-lines">
        <TaskLine label="完成工作台 Demo 原型" value="进行中" />
        <TaskLine label="梳理插件权限模型" value="今日" />
        <TaskLine label="确认桌面客户端技术路线" value="待确认" />
      </div>
    );
  }
  if (plugin.id === "calendar") {
    return (
      <div className="timeline">
        <span>10:30 产品同步</span>
        <strong>14:00-16:00 深度工作窗口</strong>
        <span>17:30 周会复盘</span>
      </div>
    );
  }
  if (plugin.id === "okr") {
    return (
      <div className="okr-meter">
        <div><span>O1 工作流收敛</span><strong>68%</strong></div>
        <div className="meter"><i style={{ width: "68%" }} /></div>
        <p>KR2 风险：插件安全边界需要提前确定。</p>
      </div>
    );
  }
  if (plugin.needsModel) {
    return (
      <div className="model-body">
        <div className="model-chip"><LockKeyhole size={14} />{instance.profile || plugin.defaultProfile}</div>
        <p>{plugin.description}</p>
        <button className="inline-command">运行一次示例</button>
      </div>
    );
  }
  if (plugin.id === "health") {
    return (
      <div className="timer-body">
        <strong>31:48</strong>
        <span>下一次站立提醒</span>
      </div>
    );
  }
  if (plugin.id === "jsonyaml") {
    return (
      <div className="code-sample">
        <code>{'{ "plugin": "ready" }'}</code>
        <span>转换为 YAML</span>
      </div>
    );
  }
  if (plugin.id === "local-cli") {
    return (
      <div className="cli-body">
        <p>第 11 个本地插件已从 plugins 目录扫描到。</p>
        <code>~/PersonalWorkConsole/plugins/local-cli-launcher.pwc-plugin</code>
      </div>
    );
  }
  return <p className="muted-copy">{plugin.description}</p>;
}

function TaskLine({ label, value }) {
  return (
    <div className="task-line">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function PluginLibraryItem({ plugin, added, onAdd }) {
  const Icon = plugin.icon;
  return (
    <div className="library-item">
      <div className={`library-icon accent-${plugin.accent}`}><Icon size={18} /></div>
      <div className="library-copy">
        <div>
          <strong>{plugin.name}</strong>
          <span>{plugin.category}</span>
        </div>
        <p>{plugin.description}</p>
        <small>{plugin.packageName}</small>
      </div>
      <button onClick={onAdd}>
        {added ? "再添加" : "添加"}
      </button>
    </div>
  );
}

function SettingsModal({ onClose, onOpenSecurity, onOpenPlugins }) {
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <section className="modal settings-modal">
        <header className="modal-header">
          <div>
            <p className="eyebrow">平台设置</p>
            <h2>设置</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="关闭设置">
            <X size={18} />
          </button>
        </header>
        <div className="settings-list">
          <button onClick={onOpenSecurity}>
            <ShieldCheck size={18} />
            <span>
              <strong>安全模块</strong>
              <small>管理 Secrets、Model Profiles 和插件授权。</small>
            </span>
          </button>
          <button onClick={onOpenPlugins}>
            <Library size={18} />
            <span>
              <strong>插件库</strong>
              <small>查看已复制的软件包，添加或移除工作台模块。</small>
            </span>
          </button>
          <button>
            <Download size={18} />
            <span>
              <strong>本地数据目录</strong>
              <small>~/PersonalWorkConsole，保存插件、工作台和缓存。</small>
            </span>
          </button>
          <button>
            <Bell size={18} />
            <span>
              <strong>悬浮入口</strong>
              <small>控制快速入口、通知和未来的全局快捷键。</small>
            </span>
          </button>
        </div>
      </section>
    </div>
  );
}

function SecurityModal({ onClose }) {
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <section className="modal security-modal">
        <header className="modal-header">
          <div>
            <p className="eyebrow">平台级能力</p>
            <h2>安全模块</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="关闭安全模块">
            <X size={18} />
          </button>
        </header>
        <div className="security-grid">
          <section>
            <h3>Secrets</h3>
            {secrets.map((secret) => (
              <div className="security-row" key={secret.id}>
                <KeyRound size={17} />
                <div>
                  <strong>{secret.name}</strong>
                  <span>{secret.id} · {secret.status}</span>
                </div>
                <small>{secret.scope}</small>
              </div>
            ))}
          </section>
          <section>
            <h3>Model Profiles</h3>
            {modelProfiles.map((profile) => (
              <div className="security-row" key={profile.name}>
                <Bot size={17} />
                <div>
                  <strong>{profile.name}</strong>
                  <span>{profile.provider} / {profile.model}</span>
                </div>
                <small>{profile.secret}</small>
              </div>
            ))}
          </section>
        </div>
        <p className="security-note">
          插件实例只保存 secretRef 和 model profile。API key 明文由系统安全存储托管，不进入插件包、工作台配置或导出文件。
        </p>
      </section>
    </div>
  );
}

function ConfigModal({ plugin, instance, onClose }) {
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <section className="modal config-modal">
        <header className="modal-header">
          <div>
            <p className="eyebrow">插件实例配置</p>
            <h2>{plugin.name}</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="关闭配置">
            <X size={18} />
          </button>
        </header>
        <div className="config-fields">
          <label>
            <span>插件包</span>
            <input readOnly value={plugin.packageName} />
          </label>
          <label>
            <span>当前尺寸</span>
            <input readOnly value={instance.size} />
          </label>
          {plugin.needsModel ? (
            <>
              <label>
                <span>模型 Profile</span>
                <select defaultValue={instance.profile || plugin.defaultProfile}>
                  {modelProfiles.map((profile) => (
                    <option key={profile.name}>{profile.name}</option>
                  ))}
                </select>
              </label>
              <label>
                <span>Secret 引用</span>
                <input readOnly value="•••••• 由安全模块托管" />
              </label>
            </>
          ) : (
            <div className="no-model">
              <ShieldCheck size={18} />
              这个插件不调用大模型，因此不需要配置 API key。
            </div>
          )}
        </div>
        <button className="primary-button modal-action" onClick={onClose}>保存配置</button>
      </section>
    </div>
  );
}

export default App;
