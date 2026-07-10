# MVP 原生可靠性修复 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 修复本轮 code review 发现的原生权限、提醒补发、持久化可靠性、依赖可复现性和布局恢复问题，使 macOS `.app` 的关键 MVP 闭环可以被真实验收。

**Architecture:** 保留现有 Tauri + React + TypeScript 结构，不引入新依赖、不迁移到原生调度器。平台权限继续由 `PlatformBridge` 隔离；提醒计算继续集中在 `reminderEngine.ts`；状态文件在 TypeScript 边界做结构校验，在 Rust 边界用临时文件加原子替换保证写入安全。

**Tech Stack:** React 19、TypeScript 7、Vitest 4、Tauri 2、Rust 标准库、react-grid-layout 2。

## Global Constraints

- 目标平台仅为 macOS，构建验收以本地 `.app` bundle 为准，不要求 `.dmg`。
- MVP 不增加 AI、API Key、云同步、账号、插件市场、第三方插件包或远程服务。
- JSON 输入/输出、二维码输入/解码结果和图片字节不得持久化或写入日志。
- 应用完全退出期间错过的提醒不得补发；睡眠恢复后只计算下一次合法触发时间。
- 只添加当前功能需要的 Tauri 最小权限；不使用 `notification:default` 等过宽权限集合。
- 不引入状态校验库、重试库或新的布局库；使用 TypeScript 与 Rust 标准能力。
- 正式代码不得从 `prototypes/` 导入；文档和代码注释默认使用中文。
- 每个行为变更先写失败测试，再写最小实现；每个任务单独提交。
- 不修改用户生成且未跟踪的 `.codegraph/`。

## 范围与非目标

### 本计划覆盖

- 修复 `package-lock.json` 对内部 registry 的绑定。
- 为剪贴板与通知补齐 Tauri capability。
- 增加由用户显式触发的通知授权入口。
- 阻止应用重启和睡眠恢复后的过期提醒补发。
- 为本地状态增加结构校验、加载失败反馈、保存失败重试和原子写入。
- 将插件恢复位置从“统一追加到底部”改为最近可用位置。
- 删除本轮审查确认的未使用存储适配器和 quick-entry 死代码。
- 重新执行前端、共享包、Rust、Tauri `.app` 与原生交互验收。

### 本计划不覆盖

- 不把提醒调度迁移到 Rust、系统后台任务或通知中心的定时 API。
- 不增加通知历史、补发队列、稍后提醒、按星期配置或 menu-bar 常驻。
- 不增加通用数据迁移框架或 `schemaVersion`；当前只校验现有结构并为缺失诊断计数补默认值。
- 不实现 Finder 跳转或 macOS 系统设置 deep link；权限被拒绝时继续展示现有文字指引。
- 不重构 `WorkbenchPage.tsx` 的整体组件结构。

## 文件变更地图

- `package-lock.json`：改为公共 npm registry 可复现的锁文件。
- `apps/desktop/src-tauri/capabilities/default.json`：声明剪贴板写入与通知最小权限。
- `apps/desktop/src/app/platform.ts`：增加显式通知授权方法，使用状态解码函数。
- `apps/desktop/src/app/platform.test.ts`：验证通知授权桥接和状态解码调用。
- `apps/desktop/src/plugins/health/HealthReminderPlugin.tsx`：提供“开启通知”操作和授权失败反馈。
- `apps/desktop/src/plugins/health/HealthReminderPlugin.test.tsx`：验证 prompt、granted、denied 和请求失败状态。
- `apps/desktop/src/plugins/health/reminderEngine.ts`：提供到期判断和错过提醒重排纯函数。
- `apps/desktop/src/plugins/health/reminderEngine.test.ts`：覆盖启动恢复、睡眠恢复和 `lastTriggeredAt` 保持语义。
- `packages/storage/src/index.ts`：增加状态结构校验与诊断计数兼容填充，删除未使用适配器。
- `packages/storage/src/index.test.ts`：覆盖合法状态、损坏 JSON、非法结构和缺失计数。
- `apps/desktop/src/workbench/WorkbenchPage.tsx`：处理加载/保存错误、保存重试、启动与睡眠恢复重排，并删除 quick-entry 死代码。
- `apps/desktop/src/workbench/WorkbenchPage.test.tsx`：覆盖加载失败、保存失败、重试、过期提醒不补发和正常到期仍发送。
- `apps/desktop/src-tauri/src/lib.rs`：改为临时文件写入、同步和原子替换。
- `packages/workbench-core/src/index.ts`：寻找最近不重叠的网格位置。
- `packages/workbench-core/src/index.test.ts`：覆盖复杂碰撞和恢复位置。
- `apps/desktop/src/app/App.test.tsx`、`apps/desktop/src/plugins/json/JsonToolsPlugin.test.tsx`、`apps/desktop/src/plugins/qr/QrCodePlugin.test.tsx`：补齐新增的 `PlatformBridge` mock 方法。
- `docs/changes/0002-native-reliability-hardening/superpowers/reviews/mvp-native-reliability-hardening-acceptance.md`：记录本轮 fresh verification 与原生手动验收。

---

### Task 1: 让依赖锁文件脱离内部 registry

**Files:**
- Modify: `package-lock.json`

**Interfaces:**
- Consumes: 根目录 npm workspaces 和现有精确依赖版本。
- Produces: 在无法访问 `bnpm.byted.org` 的干净环境中可执行的 `package-lock.json`。

- [ ] **Step 1: 运行失败检查，确认锁文件仍绑定内部源**

Run:

```bash
node -e "const fs=require('fs');const s=fs.readFileSync('package-lock.json','utf8');if(!s.includes('https://bnpm.byted.org'))process.exit(1);console.log('internal registry references found')"
```

Expected: PASS，并输出 `internal registry references found`。这个检查证明当前缺陷存在。

- [ ] **Step 2: 使用公共 registry 重新生成锁文件，不改变依赖版本**

Run:

```bash
npm install --package-lock-only --ignore-scripts --registry=https://registry.npmjs.org --replace-registry-host=always
```

Expected: exit 0；`package.json` 不发生变化。

- [ ] **Step 3: 验证内部地址已经清零**

Run:

```bash
node -e "const fs=require('fs');const s=fs.readFileSync('package-lock.json','utf8');const n=(s.match(/https:\/\/bnpm\.byted\.org/g)||[]).length;console.log(n);process.exit(n===0?0:1)"
```

Expected: 输出 `0`，exit 0。

- [ ] **Step 4: 验证干净安装可完成**

Run:

```bash
npm ci --ignore-scripts --registry=https://registry.npmjs.org
```

Expected: exit 0，且不访问 `bnpm.byted.org`。

- [ ] **Step 5: 提交锁文件修复**

```bash
git add package-lock.json
git commit -m "fix: make dependency lockfile portable"
```

### Task 2: 打通 Tauri capability 与显式通知授权

**Files:**
- Modify: `apps/desktop/src-tauri/capabilities/default.json`
- Modify: `apps/desktop/src/app/platform.ts:1-75`
- Modify: `apps/desktop/src/app/platform.test.ts:1-99`
- Modify: `apps/desktop/src/plugins/health/HealthReminderPlugin.tsx:91-141,343-348`
- Modify: `apps/desktop/src/plugins/health/HealthReminderPlugin.test.tsx:8-18,160-175`
- Modify: `apps/desktop/src/app/App.test.tsx`
- Modify: `apps/desktop/src/workbench/WorkbenchPage.test.tsx`
- Modify: `apps/desktop/src/plugins/json/JsonToolsPlugin.test.tsx`
- Modify: `apps/desktop/src/plugins/qr/QrCodePlugin.test.tsx`

**Interfaces:**
- Consumes: `@tauri-apps/plugin-notification` 的 `isPermissionGranted`、`requestPermission`、`sendNotification`。
- Produces: `PlatformBridge.requestNotificationPermission(): Promise<NotificationPermissionStatus>`；健康提醒插件通过用户点击调用它。

- [ ] **Step 1: 为 capability 写失败检查**

Run:

```bash
node -e "const p=require('./apps/desktop/src-tauri/capabilities/default.json');const need=['clipboard-manager:allow-write-text','notification:allow-is-permission-granted'];const missing=need.filter(x=>!p.permissions.includes(x));console.error(missing);process.exit(missing.length?1:0)"
```

Expected: FAIL，并列出两个缺失权限。

- [ ] **Step 2: 为平台授权方法写失败测试**

在 `apps/desktop/src/app/platform.test.ts` 增加：

```ts
it("由用户操作请求通知权限并返回 granted", async () => {
  requestPermission.mockResolvedValue("granted");

  const bridge = createTauriPlatformBridge();

  await expect(bridge.requestNotificationPermission()).resolves.toBe("granted");
  expect(requestPermission).toHaveBeenCalledTimes(1);
});

it("用户拒绝通知权限时返回 denied", async () => {
  requestPermission.mockResolvedValue("denied");

  const bridge = createTauriPlatformBridge();

  await expect(bridge.requestNotificationPermission()).resolves.toBe("denied");
});
```

- [ ] **Step 3: 为健康提醒授权按钮写失败测试**

在 `apps/desktop/src/plugins/health/HealthReminderPlugin.test.tsx` 增加：

```tsx
it("通知状态为 prompt 时允许用户显式开启通知", async () => {
  const requestNotificationPermission = vi.fn(async () => "granted" as const);

  render(
    <HealthReminderPlugin
      onRulesChange={vi.fn()}
      platform={bridge({
        getNotificationPermissionStatus: vi.fn(async () => "prompt" as const),
        requestNotificationPermission,
      })}
      rules={[intervalRule()]}
    />,
  );

  await userEvent.click(await screen.findByRole("button", { name: "开启通知" }));

  expect(requestNotificationPermission).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(screen.queryByText("通知权限尚未开启")).not.toBeInTheDocument());
});

it("请求通知权限失败时不静默失败", async () => {
  render(
    <HealthReminderPlugin
      onRulesChange={vi.fn()}
      platform={bridge({
        getNotificationPermissionStatus: vi.fn(async () => "prompt" as const),
        requestNotificationPermission: vi.fn(async () => {
          throw new Error("permission request failed");
        }),
      })}
      rules={[intervalRule()]}
    />,
  );

  await userEvent.click(await screen.findByRole("button", { name: "开启通知" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("无法请求通知权限");
});
```

- [ ] **Step 4: 运行定向测试，确认接口和按钮尚不存在**

Run:

```bash
npm test --workspace apps/desktop -- --run src/app/platform.test.ts src/plugins/health/HealthReminderPlugin.test.tsx
```

Expected: FAIL，错误指向 `requestNotificationPermission` 缺失或“开启通知”按钮不存在。

- [ ] **Step 5: 添加最小 Tauri capability**

将 `apps/desktop/src-tauri/capabilities/default.json` 改为：

```json
{
  "$schema": "../gen/schemas/desktop-schema.json",
  "identifier": "default",
  "windows": ["main"],
  "permissions": [
    "core:default",
    "clipboard-manager:allow-write-text",
    "notification:allow-is-permission-granted"
  ]
}
```

锁定版本 `@tauri-apps/plugin-notification@2.3.3` 在 macOS 上通过 Web Notification API 执行 `requestPermission()` 和 `sendNotification()`；只有默认状态下的 `isPermissionGranted()` 会调用 Tauri command。因此 capability 不增加未被当前实现调用的 `allow-request-permission` 或 `allow-notify`。

- [ ] **Step 6: 扩展 PlatformBridge，并保持状态查询不主动弹窗**

在 `apps/desktop/src/app/platform.ts` 修改导入和接口：

```ts
import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from "@tauri-apps/plugin-notification";

export interface PlatformBridge {
  loadAppState(): Promise<AppState | null>;
  saveAppState(state: AppState): Promise<void>;
  getDataFilePath(): Promise<string>;
  getNotificationPermissionStatus(): Promise<NotificationPermissionStatus>;
  requestNotificationPermission(): Promise<NotificationPermissionStatus>;
  sendDesktopNotification(payload: NotificationPayload): Promise<void>;
  writeClipboard(text: string): Promise<void>;
}
```

在 `createTauriPlatformBridge()` 返回值中加入：

```ts
async requestNotificationPermission() {
  const permission = await requestPermission();
  return resolveNotificationPermissionStatus(permission === "granted", permission);
},
```

不要修改 `getNotificationPermissionStatus()` 的无副作用语义，也不要在 `sendDesktopNotification()` 中后台弹出授权框。

- [ ] **Step 7: 在健康提醒权限条中加入显式授权操作**

在 `HealthReminderPlugin` 中增加：

```ts
const [permissionRequestError, setPermissionRequestError] = useState<string | null>(null);

async function handleRequestNotificationPermission() {
  setPermissionRequestError(null);
  try {
    setNotificationPermissionStatus(await platform.requestNotificationPermission());
  } catch {
    setPermissionRequestError("无法请求通知权限，请在系统设置中开启。");
  }
}
```

将权限条渲染为：

```tsx
{permissionMessage ? (
  <div className="health-reminder__permission" role="status">
    <strong>{permissionMessage.title}</strong>
    <p>{permissionMessage.description}</p>
    {notificationPermissionStatus === "prompt" ? (
      <button className="secondary-button" onClick={() => void handleRequestNotificationPermission()} type="button">
        开启通知
      </button>
    ) : null}
    {permissionRequestError ? <p role="alert">{permissionRequestError}</p> : null}
  </div>
) : null}
```

- [ ] **Step 8: 为所有 PlatformBridge 测试替身补齐新方法**

在以下文件各自的 `bridge()` 返回对象中加入同一字段：

```ts
requestNotificationPermission: vi.fn(async () => "granted" as const),
```

文件清单：

```text
apps/desktop/src/app/App.test.tsx
apps/desktop/src/workbench/WorkbenchPage.test.tsx
apps/desktop/src/plugins/health/HealthReminderPlugin.test.tsx
apps/desktop/src/plugins/json/JsonToolsPlugin.test.tsx
apps/desktop/src/plugins/qr/QrCodePlugin.test.tsx
```

- [ ] **Step 9: 运行 capability 检查和桌面端测试**

Run:

```bash
node -e "const p=require('./apps/desktop/src-tauri/capabilities/default.json');const need=['clipboard-manager:allow-write-text','notification:allow-is-permission-granted'];const missing=need.filter(x=>!p.permissions.includes(x));console.error(missing);process.exit(missing.length?1:0)"
npm test --workspace apps/desktop -- --run
```

Expected: capability 检查 exit 0；桌面端全部测试通过。

- [ ] **Step 10: 提交原生权限闭环**

```bash
git add apps/desktop/src-tauri/capabilities/default.json apps/desktop/src/app/platform.ts apps/desktop/src/app/platform.test.ts apps/desktop/src/plugins/health/HealthReminderPlugin.tsx apps/desktop/src/plugins/health/HealthReminderPlugin.test.tsx apps/desktop/src/app/App.test.tsx apps/desktop/src/workbench/WorkbenchPage.test.tsx apps/desktop/src/plugins/json/JsonToolsPlugin.test.tsx apps/desktop/src/plugins/qr/QrCodePlugin.test.tsx
git commit -m "fix: complete native permission flow"
```

### Task 3: 校验本地状态并处理加载失败

**Files:**
- Modify: `packages/storage/src/index.ts:18-81`
- Modify: `packages/storage/src/index.test.ts:1-24`
- Modify: `apps/desktop/src/app/platform.ts:4,45-48`
- Modify: `apps/desktop/src/app/platform.test.ts`
- Modify: `apps/desktop/src/workbench/WorkbenchPage.tsx:179-222,820-832`
- Modify: `apps/desktop/src/workbench/WorkbenchPage.test.tsx`

**Interfaces:**
- Consumes: `AppState`、`createEmptyAppState(nowIso)` 和 Tauri 返回的原始 JSON 字符串。
- Produces: `decodeAppState(raw: string): AppState`；加载失败时工作台显示可重试错误，不覆盖原文件。

- [ ] **Step 1: 为状态解码写失败测试**

将 `packages/storage/src/index.test.ts` 的现有导入改为：

```ts
import { createEmptyAppState, decodeAppState, MemoryStorageAdapter } from "./index";
```

再增加：

```ts

it("拒绝损坏的 JSON", () => {
  expect(() => decodeAppState("{bad")).toThrow("本地状态文件无法解析");
});

it("拒绝缺少核心数组的状态", () => {
  expect(() =>
    decodeAppState('{"workspace":{"id":"main"}}'),
  ).toThrow("本地状态文件结构无效");
});

it("为旧状态补齐缺失的诊断计数", () => {
  const state = createEmptyAppState("2026-07-09T00:00:00.000Z");
  const raw = JSON.stringify({
    ...state,
    diagnostics: { pluginInstancesAdded: 3 },
  });

  expect(decodeAppState(raw).diagnostics).toEqual({
    pluginInstancesAdded: 3,
    layoutSaves: 0,
    healthNotificationsSent: 0,
    jsonFormatOperations: 0,
    jsonCompressOperations: 0,
    qrGenerateOperations: 0,
    qrDecodeOperations: 0,
    notificationPermissionFailures: 0,
  });
});
```

在 `apps/desktop/src/app/platform.test.ts` 增加桥接测试：

```ts
it("本地状态 JSON 损坏时拒绝加载", async () => {
  invoke.mockResolvedValue("{bad");

  const bridge = createTauriPlatformBridge();

  await expect(bridge.loadAppState()).rejects.toThrow("本地状态文件无法解析");
});
```

- [ ] **Step 2: 为工作台加载失败与重试写失败测试**

在 `WorkbenchPage.test.tsx` 增加：

```tsx
it("状态加载失败时展示错误且允许重试", async () => {
  const loadAppState = vi
    .fn()
    .mockRejectedValueOnce(new Error("invalid app state"))
    .mockResolvedValueOnce(createEmptyAppState("2026-07-10T00:00:00.000Z"));

  render(<WorkbenchPage platform={bridge({ loadAppState })} />);

  expect(await screen.findByRole("alert")).toHaveTextContent("无法读取本地工作台数据");
  await userEvent.click(screen.getByRole("button", { name: "重试加载" }));

  expect(await screen.findByText("还没有工具在工作台上")).toBeInTheDocument();
  expect(loadAppState).toHaveBeenCalledTimes(2);
});
```

- [ ] **Step 3: 运行定向测试，确认失败**

Run:

```bash
npm test --workspace @pwc/storage -- --run src/index.test.ts
npm test --workspace apps/desktop -- --run src/workbench/WorkbenchPage.test.tsx src/app/platform.test.ts
```

Expected: FAIL，原因是 `decodeAppState`、错误状态和重试按钮尚不存在。

- [ ] **Step 4: 在存储边界实现无依赖结构校验**

在 `packages/storage/src/index.ts` 增加以下最小校验。它只验证当前运行时会直接读取的字段，不引入通用 schema 框架：

```ts
const diagnosticKeys: Array<keyof DiagnosticCounters> = [
  "pluginInstancesAdded",
  "layoutSaves",
  "healthNotificationsSent",
  "jsonFormatOperations",
  "jsonCompressOperations",
  "qrGenerateOperations",
  "qrDecodeOperations",
  "notificationPermissionFailures",
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isLayoutItem(value: unknown): value is LayoutItem {
  return (
    isRecord(value) &&
    typeof value.instanceId === "string" &&
    typeof value.x === "number" &&
    typeof value.y === "number" &&
    typeof value.w === "number" &&
    typeof value.h === "number" &&
    typeof value.minW === "number" &&
    typeof value.minH === "number" &&
    (value.maxW === undefined || typeof value.maxW === "number") &&
    (value.maxH === undefined || typeof value.maxH === "number")
  );
}

function isPluginInstance(value: unknown): value is PluginInstance {
  return (
    isRecord(value) &&
    typeof value.instanceId === "string" &&
    (value.pluginId === "health-reminder" ||
      value.pluginId === "json-tools" ||
      value.pluginId === "qr-code-generator") &&
    typeof value.title === "string" &&
    typeof value.enabled === "boolean" &&
    typeof value.visibleOnWorkbench === "boolean" &&
    isRecord(value.config) &&
    (value.lastLayout === null || isLayoutItem(value.lastLayout)) &&
    typeof value.createdAt === "string" &&
    typeof value.updatedAt === "string"
  );
}

function isHealthReminderRule(value: unknown): value is HealthReminderRule {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.pluginInstanceId === "string" &&
    typeof value.enabled === "boolean" &&
    (value.mode === "interval" || value.mode === "fixed-time") &&
    typeof value.title === "string" &&
    typeof value.message === "string" &&
    (value.intervalMinutes === null || typeof value.intervalMinutes === "number") &&
    (value.fixedTime === null || typeof value.fixedTime === "string") &&
    (value.lastTriggeredAt === null || typeof value.lastTriggeredAt === "string") &&
    (value.nextTriggerAt === null || typeof value.nextTriggerAt === "string") &&
    typeof value.createdAt === "string" &&
    typeof value.updatedAt === "string"
  );
}

function hasCoreAppStateShape(value: unknown): value is Omit<AppState, "diagnostics"> & {
  diagnostics?: unknown;
} {
  return (
    isRecord(value) &&
    isRecord(value.workspace) &&
    value.workspace.id === "main" &&
    typeof value.workspace.name === "string" &&
    typeof value.workspace.createdAt === "string" &&
    typeof value.workspace.updatedAt === "string" &&
    Array.isArray(value.pluginInstances) &&
    value.pluginInstances.every(isPluginInstance) &&
    Array.isArray(value.layout) &&
    value.layout.every(isLayoutItem) &&
    Array.isArray(value.healthReminderRules) &&
    value.healthReminderRules.every(isHealthReminderRule)
  );
}

function decodeDiagnostics(value: unknown): DiagnosticCounters {
  const source = isRecord(value) ? value : {};
  const result = createEmptyAppState("1970-01-01T00:00:00.000Z").diagnostics;

  for (const key of diagnosticKeys) {
    const candidate = source[key];
    if (typeof candidate === "number" && Number.isFinite(candidate) && candidate >= 0) {
      result[key] = candidate;
    }
  }

  return result;
}

export function decodeAppState(raw: string): AppState {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error("本地状态文件无法解析");
  }

  if (!hasCoreAppStateShape(value)) {
    throw new Error("本地状态文件结构无效");
  }

  return {
    workspace: value.workspace,
    pluginInstances: value.pluginInstances,
    layout: value.layout,
    healthReminderRules: value.healthReminderRules,
    diagnostics: decodeDiagnostics(value.diagnostics),
  };
}
```

- [ ] **Step 5: 让平台桥接使用解码函数**

修改 `apps/desktop/src/app/platform.ts`：

```ts
import { decodeAppState, type AppState } from "@pwc/storage";

async loadAppState() {
  const raw = await invoke<string | null>("load_app_state");
  return raw ? decodeAppState(raw) : null;
},
```

- [ ] **Step 6: 在工作台显示加载错误并支持重试**

在 `WorkbenchPage` 增加状态：

```ts
const [loadAttempt, setLoadAttempt] = useState(0);
const [loadError, setLoadError] = useState<string | null>(null);
```

将加载 effect 的主体改为：

```ts
useEffect(() => {
  let disposed = false;
  setLoadError(null);

  void (async () => {
    try {
      const savedState = await platform.loadAppState();
      if (!disposed) {
        setAppState(savedState ?? createEmptyAppState(new Date().toISOString()));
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
```

将加载空状态改为：

```tsx
{appState === null ? (
  <div className="workbench-empty">
    {loadError ? (
      <>
        <p role="alert">{loadError}</p>
        <button className="secondary-button" onClick={() => setLoadAttempt((value) => value + 1)} type="button">
          重试加载
        </button>
      </>
    ) : (
      <p>工作台加载中</p>
    )}
  </div>
) : null}
```

- [ ] **Step 7: 运行存储、平台与工作台测试**

Run:

```bash
npm test --workspace @pwc/storage -- --run src/index.test.ts
npm test --workspace apps/desktop -- --run src/app/platform.test.ts src/workbench/WorkbenchPage.test.tsx
```

Expected: 全部 PASS。

- [ ] **Step 8: 提交加载可靠性修复**

```bash
git add packages/storage/src/index.ts packages/storage/src/index.test.ts apps/desktop/src/app/platform.ts apps/desktop/src/app/platform.test.ts apps/desktop/src/workbench/WorkbenchPage.tsx apps/desktop/src/workbench/WorkbenchPage.test.tsx
git commit -m "fix: validate and recover app state loading"
```

### Task 4: 让状态保存失败可见、可重试且原子落盘

**Files:**
- Modify: `apps/desktop/src/workbench/WorkbenchPage.tsx:180-204,551-565,766-818`
- Modify: `apps/desktop/src/workbench/WorkbenchPage.test.tsx`
- Modify: `apps/desktop/src/app/app.css`
- Modify: `apps/desktop/src-tauri/src/lib.rs:1-32,65-136`

**Interfaces:**
- Consumes: `PlatformBridge.saveAppState(state)` 和 `appStateRef.current`。
- Produces: `enqueueStateSave(state, feedback?)` 串行保存；失败时展示“重试保存”；Rust 使用同目录临时文件原子替换。

- [ ] **Step 1: 为保存失败和重试写失败测试**

在 `WorkbenchPage.test.tsx` 增加：

```tsx
it("保存失败时展示错误并用最新状态重试", async () => {
  const saveAppState = vi
    .fn()
    .mockRejectedValueOnce(new Error("disk full"))
    .mockResolvedValueOnce(undefined);

  render(<WorkbenchPage platform={bridge({ saveAppState })} />);

  await userEvent.click(await screen.findByRole("button", { name: "打开插件库" }));
  await userEvent.click(screen.getByRole("button", { name: "添加 JSON 工具" }));
  await userEvent.click(screen.getByRole("button", { name: "关闭插件库" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("更改尚未保存");
  await userEvent.click(screen.getByRole("button", { name: "重试保存" }));

  await waitFor(() => expect(screen.queryByText("更改尚未保存")).not.toBeInTheDocument());
  expect(saveAppState).toHaveBeenCalledTimes(2);
  expect(saveAppState.mock.calls[1]?.[0].pluginInstances).toHaveLength(1);
});
```

- [ ] **Step 2: 扩展 Rust 测试，先约束临时文件路径和清理结果**

在测试模块的 `use super::{...}` 中加入 `temporary_data_file_path`，并增加：

```rust
#[test]
fn temporary_state_file_uses_json_tmp_extension() {
    let path = PathBuf::from("/tmp/app-state.json");
    assert_eq!(
        temporary_data_file_path(&path),
        PathBuf::from("/tmp/app-state.json.tmp")
    );
}
```

在现有保存测试中加入：

```rust
let temp_path = path.with_extension("json.tmp");
assert!(!temp_path.exists(), "成功替换后不应留下临时文件");
```

- [ ] **Step 3: 运行定向测试，确认保存错误仍被吞掉**

Run:

```bash
npm test --workspace apps/desktop -- --run src/workbench/WorkbenchPage.test.tsx
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml
```

Expected: 前端新增测试 FAIL；Rust 编译 FAIL，提示 `temporary_data_file_path` 不存在。

- [ ] **Step 4: 将保存队列改为显式错误状态**

在 `WorkbenchPage` 增加：

```ts
const [persistenceError, setPersistenceError] = useState<string | null>(null);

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
```

在 toolbar 下方增加：

```tsx
{persistenceError ? (
  <div className="persistence-error" role="alert">
    <span>{persistenceError}</span>
    <button className="secondary-button" onClick={retryPersistState} type="button">
      重试保存
    </button>
  </div>
) : null}
```

在 `app.css` 只添加这一个状态条所需的现有 token 样式，不创建新的视觉系统：

```css
.persistence-error {
  align-items: center;
  background: #fff4f2;
  border: 1px solid #d45a4c;
  display: flex;
  gap: 12px;
  justify-content: space-between;
  margin: 0 24px 12px;
  padding: 10px 12px;
}
```

- [ ] **Step 5: 使用 Rust 标准库实现同目录原子写入**

修改 `apps/desktop/src-tauri/src/lib.rs`：

```rust
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

fn temporary_data_file_path(path: &Path) -> PathBuf {
    path.with_extension("json.tmp")
}

fn save_app_state_to_path(path: &Path, state_json: &str) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }

    let temp_path = temporary_data_file_path(path);
    let mut temp_file = fs::File::create(&temp_path).map_err(|error| error.to_string())?;
    temp_file
        .write_all(state_json.as_bytes())
        .map_err(|error| error.to_string())?;
    temp_file.sync_all().map_err(|error| error.to_string())?;
    fs::rename(&temp_path, path).map_err(|error| error.to_string())
}
```

目标平台仅为 macOS，因此使用同目录 `rename` 替换现有文件；不要为 Windows 引入额外分支。

- [ ] **Step 6: 运行保存队列和 Rust 测试**

Run:

```bash
npm test --workspace apps/desktop -- --run src/workbench/WorkbenchPage.test.tsx
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml
```

Expected: 前端保存失败/重试测试、原有串行保存测试和全部 Rust 测试 PASS。

- [ ] **Step 7: 提交持久化可靠性修复**

```bash
git add apps/desktop/src/workbench/WorkbenchPage.tsx apps/desktop/src/workbench/WorkbenchPage.test.tsx apps/desktop/src/app/app.css apps/desktop/src-tauri/src/lib.rs
git commit -m "fix: make local state persistence recoverable"
```

### Task 5: 跳过应用退出和睡眠期间错过的提醒

**Files:**
- Modify: `apps/desktop/src/plugins/health/reminderEngine.ts:83-170`
- Modify: `apps/desktop/src/plugins/health/reminderEngine.test.ts:1-98`
- Modify: `apps/desktop/src/workbench/WorkbenchPage.tsx:179-379`
- Modify: `apps/desktop/src/workbench/WorkbenchPage.test.tsx:120-307`

**Interfaces:**
- Consumes: `HealthReminderRule` 和 `calculateNextTriggerAt(rule, now)`。
- Produces: `isReminderDue(rule, now)`；`rescheduleMissedRules(rules, now)` 返回 `{ rules, changed }`，且不修改 `lastTriggeredAt`。

- [ ] **Step 1: 为错过提醒重排写纯函数失败测试**

在 `reminderEngine.test.ts` 增加：

```ts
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

it("尚未到期的提醒保持对象引用不变", () => {
  const rule = createIntervalRule(
    { title: "站起来", message: "活动", intervalMinutes: 45, enabled: true },
    new Date("2026-07-10T10:00:00.000Z"),
  );

  const result = rescheduleMissedRules([rule], new Date("2026-07-10T10:10:00.000Z"));

  expect(result).toEqual({ rules: [rule], changed: false });
  expect(result.rules[0]).toBe(rule);
});
```

- [ ] **Step 2: 为重启后不补发写失败测试**

在 `WorkbenchPage.test.tsx` 增加：

```tsx
it("启动时只重排退出期间错过的提醒而不补发", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-07-10T11:00:00.000Z"));

  try {
    const initialState = stateWithIntervalReminder({
      nextTriggerAt: "2026-07-10T10:30:00.000Z",
    });
    const sendDesktopNotification = vi.fn(async () => undefined);
    const saveAppState = vi.fn(async () => undefined);

    render(
      <WorkbenchPage
        platform={bridge({
          loadAppState: vi.fn(async () => initialState),
          saveAppState,
          sendDesktopNotification,
        })}
      />,
    );

    await act(async () => Promise.resolve());
    await act(async () => vi.advanceTimersByTimeAsync(30_000));

    expect(sendDesktopNotification).not.toHaveBeenCalled();
    expect(getLatestSavedState(saveAppState).healthReminderRules[0]).toMatchObject({
      lastTriggeredAt: null,
      nextTriggerAt: "2026-07-10T11:45:00.000Z",
    });
  } finally {
    vi.useRealTimers();
  }
});
```

先在 `WorkbenchPage.test.tsx` 增加导入：

```ts
import { addOrRestorePlugin } from "@pwc/workbench-core";
```

再将当前测试内构造完整健康状态的重复代码提取为测试文件内私有 helper：

```ts
function stateWithIntervalReminder(
  patch: Partial<ReturnType<typeof createEmptyAppState>["healthReminderRules"][number]> = {},
) {
  const state = createEmptyAppState("2026-07-10T09:00:00.000Z");
  const withPlugin = addOrRestorePlugin(state, "health-reminder", "2026-07-10T09:00:00.000Z");
  withPlugin.healthReminderRules = [{
    id: "rule-1",
    pluginInstanceId: "health-reminder-main",
    enabled: true,
    mode: "interval",
    title: "站起来",
    message: "喝水走动",
    intervalMinutes: 45,
    fixedTime: null,
    lastTriggeredAt: null,
    nextTriggerAt: "2026-07-10T10:45:00.000Z",
    createdAt: "2026-07-10T09:00:00.000Z",
    updatedAt: "2026-07-10T09:00:00.000Z",
    ...patch,
  }];
  return withPlugin;
}
```

- [ ] **Step 3: 为睡眠式长间隔恢复写失败测试**

```tsx
it("轮询间隔异常拉长时跳过错过提醒", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-07-10T10:00:00.000Z"));

  try {
    const initialState = stateWithIntervalReminder({
      nextTriggerAt: "2026-07-10T10:45:00.000Z",
    });
    const sendDesktopNotification = vi.fn(async () => undefined);
    const saveAppState = vi.fn(async () => undefined);

    render(<WorkbenchPage platform={bridge({
      loadAppState: vi.fn(async () => initialState),
      saveAppState,
      sendDesktopNotification,
    })} />);

    await act(async () => Promise.resolve());
    vi.setSystemTime(new Date("2026-07-10T12:00:00.000Z"));
    await act(async () => vi.advanceTimersByTimeAsync(30_000));

    expect(sendDesktopNotification).not.toHaveBeenCalled();
    expect(getLatestSavedState(saveAppState).healthReminderRules[0].nextTriggerAt)
      .toBe("2026-07-10T12:45:30.000Z");
  } finally {
    vi.useRealTimers();
  }
});
```

- [ ] **Step 4: 运行提醒测试，确认当前实现会错误发送**

Run:

```bash
npm test --workspace apps/desktop -- --run src/plugins/health/reminderEngine.test.ts src/workbench/WorkbenchPage.test.tsx
```

Expected: FAIL；`sendDesktopNotification` 被调用或重排 helper 不存在。

- [ ] **Step 5: 实现到期判断和错过提醒重排**

在 `reminderEngine.ts` 增加：

```ts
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
```

- [ ] **Step 6: 启动时重排持久化的过期规则**

在 `WorkbenchPage` 导入两个 helper，并增加：

```ts
const lastHealthCheckAtRef = useRef<number | null>(null);
```

状态加载成功后，在 `setAppState` 前执行：

```ts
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

lastHealthCheckAtRef.current = now.getTime();
if (reconciled.changed) {
  persistState(initialState);
} else {
  setAppState(initialState);
  appStateRef.current = initialState;
}
```

- [ ] **Step 7: 长轮询间隔后只重排、不发送**

在 `checkHealthReminders()` 开头统一创建 `now`，并替换 due 过滤：

```ts
const now = new Date();
const previousCheckAt = lastHealthCheckAtRef.current;
const resumedAfterGap =
  previousCheckAt !== null && now.getTime() - previousCheckAt > CHECK_INTERVAL_MS * 2;
lastHealthCheckAtRef.current = now.getTime();

if (resumedAfterGap) {
  const reconciled = rescheduleMissedRules(currentState.healthReminderRules, now);
  if (reconciled.changed) {
    persistState({
      ...currentState,
      workspace: { ...currentState.workspace, updatedAt: now.toISOString() },
      healthReminderRules: reconciled.rules,
    });
  }
  return;
}

const dueRules = currentState.healthReminderRules.filter((rule) => isReminderDue(rule, now));
```

删除函数后方重复的 `const now = new Date()`；正常 30 秒轮询到期仍保持发送行为。

- [ ] **Step 8: 运行提醒与工作台测试**

Run:

```bash
npm test --workspace apps/desktop -- --run src/plugins/health/reminderEngine.test.ts src/workbench/WorkbenchPage.test.tsx
```

Expected: 启动恢复、长间隔恢复、正常到期一次发送、通知失败计数全部 PASS。

- [ ] **Step 9: 提交提醒语义修复**

```bash
git add apps/desktop/src/plugins/health/reminderEngine.ts apps/desktop/src/plugins/health/reminderEngine.test.ts apps/desktop/src/workbench/WorkbenchPage.tsx apps/desktop/src/workbench/WorkbenchPage.test.tsx
git commit -m "fix: skip missed health notifications"
```

### Task 6: 恢复插件时寻找最近可用网格位置

**Files:**
- Modify: `packages/workbench-core/src/index.ts:36-57`
- Modify: `packages/workbench-core/src/index.test.ts`

**Interfaces:**
- Consumes: 12 列网格、`LayoutItem`、现有 `isOverlapping`。
- Produces: `placeLayoutItem()` 在有限候选集中选择与首选坐标 Manhattan 距离最小的合法位置。

- [ ] **Step 1: 写失败测试，证明“统一追加到底部”不是最近位置**

在 `packages/workbench-core/src/index.test.ts` 增加：

```ts
it("恢复插件时选择最近的不重叠位置而不是布局底部", () => {
  let state = createEmptyAppState(now);
  state = addOrRestorePlugin(state, "health-reminder", now);
  state = addOrRestorePlugin(state, "json-tools", now);
  state = addOrRestorePlugin(state, "qr-code-generator", now);

  expect(state.layout.find((item) => item.instanceId === "qr-code-generator-main")).toMatchObject({
    x: 4,
    y: 0,
  });
});
```

- [ ] **Step 2: 运行测试，确认当前得到 x=0 且 y 位于底部**

Run:

```bash
npm test --workspace @pwc/workbench-core -- --run src/index.test.ts
```

Expected: FAIL，二维码布局不是 `{ x: 4, y: 0 }`。

- [ ] **Step 3: 实现有限的最近位置扫描**

在 `packages/workbench-core/src/index.ts` 增加常量并替换 `placeLayoutItem`：

```ts
const GRID_COLUMNS = 12;

function placeLayoutItem(layout: LayoutItem[], preferred: LayoutItem): LayoutItem {
  if (layout.every((item) => !isOverlapping(item, preferred))) {
    return preferred;
  }

  const maxX = Math.max(0, GRID_COLUMNS - preferred.w);
  const maxY = getBottom(layout);
  let best: LayoutItem | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (let y = 0; y <= maxY; y += 1) {
    for (let x = 0; x <= maxX; x += 1) {
      const candidate = { ...preferred, x, y };
      if (layout.some((item) => isOverlapping(item, candidate))) {
        continue;
      }

      const distance = Math.abs(x - preferred.x) + Math.abs(y - preferred.y);
      if (distance < bestDistance) {
        best = candidate;
        bestDistance = distance;
      }
    }
  }

  return best ?? { ...preferred, x: 0, y: maxY };
}
```

这个 O(网格候选数 × 插件数) 扫描只服务 MVP 三个插件，不添加索引或布局抽象。

- [ ] **Step 4: 更新被旧追加语义影响的现有断言**

仅修改明确断言旧 `{ x: 0, y: getBottom(...) }` 行为的测试期望；保留以下验收：

```ts
expect(new Set(updated.layout.map((item) => item.instanceId)).size).toBe(updated.layout.length);
expect(updated.layout.every((item) => item.x >= 0 && item.x + item.w <= 12)).toBe(true);
```

- [ ] **Step 5: 运行 workbench-core 全部测试**

Run:

```bash
npm test --workspace @pwc/workbench-core -- --run src/index.test.ts
```

Expected: 全部 PASS。

- [ ] **Step 6: 提交布局修复**

```bash
git add packages/workbench-core/src/index.ts packages/workbench-core/src/index.test.ts
git commit -m "fix: restore plugins to nearest layout slot"
```

### Task 7: 删除未使用抽象与 quick-entry 死代码

**Files:**
- Modify: `packages/storage/src/index.ts:42-45,71-81`
- Modify: `packages/storage/src/index.test.ts:2,15-24`
- Modify: `apps/desktop/src/workbench/WorkbenchPage.tsx:41,195-197,660-671,991-1028`

**Interfaces:**
- Consumes: Task 3 保留下来的 `AppState`、`decodeAppState`、`createEmptyAppState`。
- Produces: 不改变任何公开产品行为；预计净删除约 45 行。

- [ ] **Step 1: 先运行现有测试建立绿色基线**

Run:

```bash
npm test --workspace @pwc/storage -- --run src/index.test.ts
npm test --workspace apps/desktop -- --run src/workbench/WorkbenchPage.test.tsx
```

Expected: 全部 PASS。

- [ ] **Step 2: 删除未被生产代码使用的存储适配器**

从 `packages/storage/src/index.ts` 删除：

```ts
export interface StorageAdapter {
  load(): Promise<AppState | null>;
  save(state: AppState): Promise<void>;
}

export class MemoryStorageAdapter implements StorageAdapter {
  private state: AppState | null = null;

  async load(): Promise<AppState | null> {
    return this.state;
  }

  async save(state: AppState): Promise<void> {
    this.state = state;
  }
}
```

从 `packages/storage/src/index.test.ts` 删除 `MemoryStorageAdapter` 导入和 `describe("MemoryStorageAdapter", ...)` 测试块。保留 `createEmptyAppState` 与 `decodeAppState` 测试。

- [ ] **Step 3: 删除 quick-entry 未使用类型、refs 和转发函数**

从 `WorkbenchPage.tsx` 删除：

```ts
type QuickAction = "drawer" | "edit" | "settings";
const quickDrawerTriggerRef = useRef<HTMLButtonElement | null>(null);
const quickEditTriggerRef = useRef<HTMLButtonElement | null>(null);
const quickSettingsTriggerRef = useRef<HTMLButtonElement | null>(null);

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
```

将快速编辑按钮改为直接调用：

```tsx
onClick={toggleEditing}
```

删除三个 quick-entry 按钮上的对应 `ref={...}` 属性。设置和插件库按钮继续通过 `event.currentTarget` 传递焦点恢复 opener。

- [ ] **Step 4: 运行测试与 TypeScript 构建，证明纯删除没有行为变化**

Run:

```bash
npm test --workspace @pwc/storage -- --run src/index.test.ts
npm test --workspace apps/desktop -- --run src/workbench/WorkbenchPage.test.tsx
npm run build --workspace apps/desktop
```

Expected: 全部 PASS；TypeScript 无未使用引用或接口错误。

- [ ] **Step 5: 检查净删除量并提交**

Run:

```bash
git diff --stat
```

Expected: 本任务删除行数明显大于新增行数。

```bash
git add packages/storage/src/index.ts packages/storage/src/index.test.ts apps/desktop/src/workbench/WorkbenchPage.tsx
git commit -m "refactor: remove unused mvp scaffolding"
```

### Task 8: 完成全量自动化与原生 `.app` 验收

**Files:**
- Create: `docs/changes/0002-native-reliability-hardening/superpowers/reviews/mvp-native-reliability-hardening-acceptance.md`

**Interfaces:**
- Consumes: Tasks 1-7 的全部提交和现有 PRD/spec 验收标准。
- Produces: 可复核的 fresh verification 记录；任何未验证项必须明确标注，不能沿用 2026-07-09 的结果。

- [ ] **Step 1: 执行全量 JavaScript/TypeScript 测试**

Run:

```bash
npm test
```

Expected: `apps/desktop`、`@pwc/plugin-contract`、`@pwc/storage`、`@pwc/workbench-core` 全部 PASS，0 failed。

- [ ] **Step 2: 执行前端生产构建**

Run:

```bash
npm run build
```

Expected: `tsc` 与 Vite 均 exit 0，生成 `apps/desktop/dist/`。

- [ ] **Step 3: 执行 Rust 测试**

Run:

```bash
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml
```

Expected: 原子保存、读取缺失文件和数据路径测试全部 PASS。

- [ ] **Step 4: 构建 macOS `.app`**

Run:

```bash
npm run tauri --workspace apps/desktop -- build
```

Expected: exit 0，产出：

```text
apps/desktop/src-tauri/target/release/bundle/macos/Personal Work Console.app
```

- [ ] **Step 5: 在真实 `.app` 中验证剪贴板 capability**

手动步骤：

```text
1. 启动构建后的 Personal Work Console.app。
2. 添加 JSON 工具，格式化合法 JSON，点击“复制输出”，粘贴到 TextEdit，内容必须一致。
3. 添加二维码生成器，输入文本并点击“复制源字符串”，粘贴到 TextEdit，内容必须一致。
4. 解码合法二维码图片，点击“复制解码字符串”，粘贴结果必须一致。
5. Console 不得出现 plugin:clipboard-manager forbidden 或 permission denied。
```

- [ ] **Step 6: 在真实 `.app` 中验证通知首次授权与拒绝状态**

手动步骤：

```text
1. 在尚未授权通知的 macOS 用户环境中启动应用。
2. 健康提醒卡片显示“通知权限尚未开启”和“开启通知”按钮。
3. 点击按钮后出现系统授权请求。
4. 允许后，权限提示消失；创建 1 分钟间隔提醒，通知中心收到标题与正文。
5. 在另一轮测试中拒绝权限，卡片必须显示系统设置指引，不能静默失败。
```

- [ ] **Step 7: 验证退出期间错过提醒不补发**

手动步骤：

```text
1. 创建 1 分钟间隔提醒并确认下一次触发时间。
2. 在触发前完全退出应用。
3. 等待超过触发时间后重新启动应用。
4. 启动后不得补发旧通知。
5. 卡片中的下一次触发时间必须是重新启动时间之后约 1 分钟。
```

- [ ] **Step 8: 验证睡眠恢复后不补发**

手动步骤：

```text
1. 创建 1 分钟间隔提醒并保持应用进程运行。
2. 让 macOS 进入睡眠并跨过触发时间。
3. 唤醒系统。
4. 不得立即补发睡眠期间错过的通知。
5. 下一次触发时间必须从恢复时刻重新计算。
```

- [ ] **Step 9: 验证保存失败反馈与原文件保护**

优先依赖自动化测试。若进行手动验证，只在备份后的测试数据目录操作：

```text
1. 备份设置中显示的 app-state.json。
2. 使用不可写测试目录或临时权限限制制造保存失败。
3. 修改工作台后必须显示“更改尚未保存”和“重试保存”。
4. 恢复写权限并点击重试，提示消失，重启后修改仍存在。
5. 恢复原始备份，不得用空状态覆盖用户文件。
```

- [ ] **Step 10: 记录验收结果**

创建 `docs/changes/0002-native-reliability-hardening/superpowers/reviews/mvp-native-reliability-hardening-acceptance.md`，使用以下完整结构：

```markdown
# MVP 原生可靠性修复验收记录

## 自动化验证

- `npm test`：填写测试文件数、测试数和结果。
- `npm run build`：填写结果和产物。
- `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml`：填写测试数和结果。
- `npm run tauri --workspace apps/desktop -- build`：填写 `.app` 路径和结果。

## 原生手动验证

- JSON 复制：通过 / 失败 / 未验证，并写证据。
- 二维码生成与解码复制：通过 / 失败 / 未验证，并写证据。
- 首次通知授权：通过 / 失败 / 未验证，并写证据。
- 通知拒绝状态：通过 / 失败 / 未验证，并写证据。
- 应用退出期间错过提醒不补发：通过 / 失败 / 未验证，并写证据。
- 睡眠恢复后不补发：通过 / 失败 / 未验证，并写证据。
- 保存失败与重试：通过 / 失败 / 未验证，并写证据。

## 对抗性审查

- capability 仅包含本次所需最小权限。
- 未引入远程服务、AI、API Key 或第三方插件加载。
- JSON 和二维码临时内容未进入 AppState。
- 损坏状态文件不会被空状态静默覆盖。
- 过期提醒重排不会修改 lastTriggeredAt 或增加发送成功计数。
- `.codegraph/` 未被提交。

## 剩余风险

- 只填写实际仍未验证或无法消除的风险；没有则写“无已知剩余风险”。
```

- [ ] **Step 11: 运行最终范围审查**

Run:

```bash
git diff --check
git status --short
rg -n "api key|API Key|openai|deepseek|fetch\\(|axios|prototypes/" apps packages
rg -n "bnpm\\.byted\\.org" package-lock.json
```

Expected:

```text
git diff --check 无输出。
git status 只包含本计划范围内文件和用户已有的 .codegraph/。
apps、packages 中没有新增 AI、远程网络或 prototypes 导入。
package-lock.json 不再命中 bnpm.byted.org。
```

- [ ] **Step 12: 提交验收记录**

```bash
git add docs/changes/0002-native-reliability-hardening/superpowers/reviews/mvp-native-reliability-hardening-acceptance.md
git commit -m "docs: record mvp native hardening acceptance"
```

## 最终成功标准

- Tauri capability 明确允许剪贴板写入和本次所需通知操作，未授予无关插件权限。
- 首次安装用户可以通过健康提醒卡片主动请求通知权限。
- JSON 与二维码的三条复制路径在真实 `.app` 中成功。
- 应用退出或睡眠期间错过的提醒不补发，`lastTriggeredAt` 不被伪造。
- 正常运行期间到期提醒仍只发送一次，并重算下一次触发时间。
- 损坏状态文件显示可操作错误，不无限“加载中”，也不被空状态覆盖。
- 保存失败可见、可重试；成功保存使用同目录临时文件和原子替换。
- 锁文件不包含内部 registry 地址，公共网络环境可执行 `npm ci`。
- 插件恢复到最近可用网格位置，不产生重叠或越过 12 列边界。
- 删除未使用抽象后，全量测试、前端构建、Rust 测试和 Tauri `.app` 构建全部通过。

## 自我审查结果

- Spec coverage：本轮 code review 的六类行为问题、两类简化项和原生验收缺口均有对应任务。
- Placeholder scan：未发现占位标记、笼统错误处理步骤或未定义接口。
- Type consistency：新增平台方法统一命名为 `requestNotificationPermission()`；提醒 helper 统一为 `isReminderDue()` 和 `rescheduleMissedRules()`；状态解码统一为 `decodeAppState()`。
- Scope control：没有加入新依赖、后台服务、通用迁移框架、系统设置 deep link 或整体组件重构。
