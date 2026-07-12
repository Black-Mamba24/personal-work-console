# 花生桌面工作台体验与品牌更新实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在不破坏旧工作台数据的前提下，交付卡片级锁定、三个插件的体验修复、真实 macOS 通知闭环以及“花生桌面”品牌。

**Architecture:** 保持 `plugin-contract → storage → workbench-core → desktop` 四层边界；锁定状态进入 `LayoutItem`，组件临时状态留在插件内部。健康提醒由应用进程内的单用途 Rust 调度线程负责到期检查和即时原生发送，React 只同步规则并取回运行时快照；不新增第二状态文件，也不安排退出后通知。

**Tech Stack:** TypeScript 7、React 19、Vitest 4、react-grid-layout 2、Tauri 2、Rust 1.97、Rust 标准库 channel、serde、serde_json、chrono、lucide-react、jsQR。

## Global Constraints

- Change ID 固定为 `0004-workbench-experience-and-brand-refresh`。
- 唯一实施依据是 `docs/changes/0004-workbench-experience-and-brand-refresh/superpowers/specs/workbench-experience-and-brand-refresh.md`。
- 原生调度只允许新增 `serde`、`serde_json` 和 `chrono`；不新增异步运行时、状态管理库、数据库、动画库、云服务或独立后台服务。
- Task 14 起 Tauri identifier 必须为 `com.peanutdesktop.desktop`；`com.personalworkconsole.desktop` 只作为旧数据迁移来源。
- 默认窗口必须为 `1500×1000`，不新增最小尺寸。
- 所有新文档与代码注释使用中文；协议字段、API 名称和错误原文可保留英文。
- 每项行为变更先写失败测试，再做最小实现；每个任务结束时单独提交。
- 不修改 `prototypes/`，不清理与本 change 无关的代码。
- 通知真实 `.app` 验收未通过时，不得关闭 change。
- Mac 睡眠期间错过的提醒不补发；唤醒后基于当前时间重算下一次触发。
- 完全退出应用后不得继续通知；Rust 线程只能与应用进程同生共死。

---

## 文件结构与职责

**协议与状态**

- `packages/plugin-contract/src/index.ts`：为 `LayoutItem` 声明 `locked`。
- `packages/storage/src/index.ts`：解码新状态并把缺失 `locked` 的旧布局迁移为锁定。
- `packages/workbench-core/src/index.ts`：创建、恢复、锁定、移除和重置布局的纯状态变换。

**工作台与插件**

- `apps/desktop/src/workbench/WorkbenchPage.tsx`：卡片级网格状态、标题栏操作、入口删除、通知运行时错误。
- `apps/desktop/src/plugins/health/HealthReminderPlugin.tsx`：紧凑列表与权限状态。
- `apps/desktop/src/plugins/json/JsonToolsPlugin.tsx`：转换后自动复制与插件内 Toast。
- `apps/desktop/src/plugins/qr/QrCodePlugin.tsx`：自定义文件选择、文件名和图片粘贴。
- `apps/desktop/src/app/platform.ts`：真实通知权限与发送边界。
- `apps/desktop/src/app/app.css`：拖动、锁定反馈、紧凑布局和 Toast 样式。

**原生与品牌**

- `apps/desktop/src-tauri/src/health_scheduler.rs`：进程内健康提醒调度、时间计算、原生发送和运行时快照。
- `apps/desktop/src-tauri/src/lib.rs`：启动调度线程、注册 managed state 与三个调度 commands。
- `apps/desktop/src-tauri/Cargo.toml`：只声明调度器直接使用的 serde/时间依赖。
- `apps/desktop/src-tauri/tauri.conf.json`：产品名、窗口标题与尺寸。
- `apps/desktop/src-tauri/capabilities/default.json`：前端只保留权限查询与用户主动授权 capability。

## 当前执行状态

- Tasks 1–6 已完成并分别提交。
- Task 7A 已完成真实诊断、`notification:allow-notify` 临时修复和可见错误反馈；WebView 挂起证据触发原 spec 停止条件。
- Task 8 已完成并生成 `花生桌面.app`。
- Task 9 已形成部分验收记录，但因原生后台调度未实现而保持未收口。
- 下一步只执行 Task 7B.1 → 7B.5，然后回到 Task 9 做 fresh verification 与真实 `.app` 验收。
- `apps/desktop/src-tauri/icons/*`：从已批准概念稿生成正式图标。

---

### Task 1: 布局协议与旧状态迁移

**Files:**
- Modify: `packages/plugin-contract/src/index.ts:24`
- Modify: `packages/plugin-contract/src/index.test.ts`
- Modify: `packages/storage/src/index.ts:77`
- Modify: `packages/storage/src/index.test.ts`
- Modify: `packages/workbench-core/src/index.ts:11`
- Modify: `packages/workbench-core/src/index.test.ts`
- Modify: `apps/desktop/src/workbench/WorkbenchPage.tsx:71`
- Modify: `apps/desktop/src/workbench/WorkbenchPage.test.tsx`

**Interfaces:**
- Produces: `LayoutItem.locked: boolean`
- Produces: `decodeAppState(raw: string): AppState` 返回所有 layout 与 lastLayout 都带 `locked` 的规范化状态。
- Consumes: 无前置任务接口。

- [ ] **Step 1: 为旧状态迁移和非法锁定值写失败测试**

在 `packages/storage/src/index.test.ts` 增加：

```ts
it("缺少 locked 的旧布局和 lastLayout 会迁移为锁定", () => {
  const raw = JSON.stringify({
    workspace: {
      id: "main",
      name: "个人工作台",
      createdAt: "2026-07-09T00:00:00.000Z",
      updatedAt: "2026-07-09T00:00:00.000Z",
    },
    pluginInstances: [{
      instanceId: "json-tools-main",
      pluginId: "json-tools",
      title: "JSON 工具",
      enabled: true,
      visibleOnWorkbench: true,
      config: {},
      lastLayout: {
        instanceId: "json-tools-main",
        x: 0, y: 0, w: 4, h: 3, minW: 3, minH: 2, maxW: 8, maxH: 8,
      },
      createdAt: "2026-07-09T00:00:00.000Z",
      updatedAt: "2026-07-09T00:00:00.000Z",
    }],
    layout: [{
      instanceId: "json-tools-main",
      x: 0, y: 0, w: 4, h: 3, minW: 3, minH: 2, maxW: 8, maxH: 8,
    }],
    healthReminderRules: [],
    diagnostics: {},
  });

  const state = decodeAppState(raw);
  expect(state.layout[0].locked).toBe(true);
  expect(state.pluginInstances[0].lastLayout?.locked).toBe(true);
});

it("存在非布尔 locked 时拒绝状态", () => {
  const state = createEmptyAppState("2026-07-09T00:00:00.000Z");
  expect(() => decodeAppState(JSON.stringify({
    ...state,
    layout: [{
      instanceId: "json-tools-main",
      x: 0, y: 0, w: 4, h: 3, minW: 3, minH: 2, locked: "yes",
    }],
  }))).toThrow("本地状态文件结构无效");
});
```

- [ ] **Step 2: 运行测试并确认失败原因是 locked 尚未迁移**

Run: `npm run test --workspace @pwc/storage`

Expected: FAIL；第一个测试得到 `undefined`，或新类型尚不存在。

- [ ] **Step 3: 扩展 LayoutItem 并实现规范化解码**

在 `packages/plugin-contract/src/index.ts` 的 `LayoutItem` 中加入：

```ts
locked: boolean;
```

在 `packages/storage/src/index.ts` 使用兼容旧字段的源类型与规范化函数：

```ts
type StoredLayoutItem = Omit<LayoutItem, "locked"> & { locked?: boolean };

type StoredPluginInstance = Omit<PluginInstance, "lastLayout"> & {
  lastLayout: StoredLayoutItem | null;
};

type StoredAppState = Omit<AppState, "pluginInstances" | "layout" | "diagnostics"> & {
  pluginInstances: StoredPluginInstance[];
  layout: StoredLayoutItem[];
  diagnostics?: unknown;
};

function isStoredLayoutItem(value: unknown): value is StoredLayoutItem {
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
    (value.maxH === undefined || typeof value.maxH === "number") &&
    (value.locked === undefined || typeof value.locked === "boolean")
  );
}

function normalizeLayoutItem(value: StoredLayoutItem): LayoutItem {
  return { ...value, locked: value.locked ?? true };
}
```

把 `isPluginInstance` 的返回类型改为 `StoredPluginInstance`，并让 `lastLayout` 使用 `isStoredLayoutItem` 校验；把 `hasCoreAppStateShape` 的返回类型改为 `StoredAppState`，让 `layout` 使用 `isStoredLayoutItem` 校验。在 `decodeAppState` 返回前按以下方式分别规范化 `layout` 与 `pluginInstances[].lastLayout`，不得直接返回原始对象：

```ts
return {
  workspace: value.workspace,
  pluginInstances: value.pluginInstances.map((instance) => ({
    ...instance,
    lastLayout:
      instance.lastLayout === null ? null : normalizeLayoutItem(instance.lastLayout),
  })),
  layout: value.layout.map(normalizeLayoutItem),
  healthReminderRules: value.healthReminderRules,
  diagnostics: decodeDiagnostics(value.diagnostics),
};
```

- [ ] **Step 4: 更新现有类型夹具**

为 `packages/plugin-contract/src/index.test.ts`、`packages/storage/src/index.test.ts` 以及编译器指出的所有 `LayoutItem` 字面量增加显式 `locked`。新格式夹具使用 `locked: false` 或测试所需值；只有迁移测试故意省略该字段。

同时机械补齐三个生产构造点，确保本任务提交后整个 workspace 仍可编译：

```ts
// packages/workbench-core/src/index.ts createLayoutItem
locked: false,

// apps/desktop/src/workbench/WorkbenchPage.tsx createFallbackLayout
locked: true,

// apps/desktop/src/workbench/WorkbenchPage.tsx 旧 fromGridLayout 临时保持现有全局编辑语义
locked: false,
```

Task 2 会补齐核心锁定变换，Task 3 会用网格 `static` 替换 `fromGridLayout` 的临时固定值；Task 1 不提前改变当前 UI 行为。

- [ ] **Step 5: 运行协议与存储测试**

Run: `npm run test --workspace @pwc/plugin-contract`

Expected: PASS。

Run: `npm run test --workspace @pwc/storage`

Expected: PASS，包含旧数据迁移和非法值拒绝测试。

Run: `npm run build`

Expected: PASS，证明必填字段没有留下未更新的生产构造点。

- [ ] **Step 6: 提交协议与迁移**

```bash
git add packages/plugin-contract/src packages/storage/src packages/workbench-core/src/index.ts packages/workbench-core/src/index.test.ts apps/desktop/src/workbench/WorkbenchPage.tsx apps/desktop/src/workbench/WorkbenchPage.test.tsx
git commit -m "feat: migrate persisted card lock state"
```

---

### Task 2: 工作台核心锁定状态变换

**Files:**
- Modify: `packages/workbench-core/src/index.ts`
- Modify: `packages/workbench-core/src/index.test.ts`

**Interfaces:**
- Consumes: `LayoutItem.locked: boolean`（Task 1）。
- Produces: `setPluginLayoutLocked(state: AppState, instanceId: string, locked: boolean, nowIso: string): AppState`。
- Produces: 新插件 `locked: false`；恢复、移除和 reset 保留锁定状态。

- [ ] **Step 1: 写核心状态失败测试**

在 `packages/workbench-core/src/index.test.ts` 增加四个断言：

```ts
it("新插件默认解锁", () => {
  const next = addOrRestorePlugin(createEmptyAppState(now), "json-tools", now);
  expect(next.layout[0].locked).toBe(false);
  expect(next.pluginInstances[0].lastLayout?.locked).toBe(false);
});

it("切换锁定会同步 layout 与 lastLayout", () => {
  const added = addOrRestorePlugin(createEmptyAppState(now), "json-tools", now);
  const next = setPluginLayoutLocked(added, "json-tools-main", true, later);
  expect(next.layout[0].locked).toBe(true);
  expect(next.pluginInstances[0].lastLayout?.locked).toBe(true);
});

it("移除后恢复保留锁定状态", () => {
  const added = addOrRestorePlugin(createEmptyAppState(now), "json-tools", now);
  const locked = setPluginLayoutLocked(added, "json-tools-main", true, later);
  const removed = removePluginFromWorkbench(locked, "json-tools-main", later);
  const restored = addOrRestorePlugin(removed, "json-tools", later);
  expect(restored.layout[0].locked).toBe(true);
});

it("重置位置尺寸时保留锁定状态", () => {
  const added = addOrRestorePlugin(createEmptyAppState(now), "json-tools", now);
  const locked = setPluginLayoutLocked(added, "json-tools-main", true, later);
  expect(resetLayout(locked, later).layout[0].locked).toBe(true);
});
```

- [ ] **Step 2: 运行核心测试并确认失败**

Run: `npm run test --workspace @pwc/workbench-core`

Expected: FAIL；`setPluginLayoutLocked` 尚未导出，或新布局缺少 `locked`。

- [ ] **Step 3: 实现最小状态变换**

确认 Task 1 的 `createLayoutItem` 保持 `locked: false`，让 `isSameLayout` 比较 `locked`。新增：

```ts
export function setPluginLayoutLocked(
  state: AppState,
  instanceId: string,
  locked: boolean,
  nowIso: string,
): AppState {
  const current = state.layout.find((item) => item.instanceId === instanceId);
  if (!current || current.locked === locked) {
    return state;
  }

  return updateLayout(
    state,
    state.layout.map((item) =>
      item.instanceId === instanceId ? { ...item, locked } : item,
    ),
    nowIso,
  );
}
```

在 `resetLayout` 中，从当前 layout 或 `lastLayout` 读取锁定状态，再覆盖新建布局的默认值：

```ts
const previous = state.layout.find((layout) => layout.instanceId === item.instanceId)
  ?? item.lastLayout;
const layoutItem = {
  ...createLayoutItem(item.instanceId, item.pluginId, 0, 0),
  locked: previous?.locked ?? true,
};
```

- [ ] **Step 4: 运行核心测试**

Run: `npm run test --workspace @pwc/workbench-core`

Expected: PASS。

- [ ] **Step 5: 提交核心状态变换**

```bash
git add packages/workbench-core/src
git commit -m "feat: persist per-card layout locks"
```

---

### Task 3: 卡片级拖动、锁定反馈与入口精简

**Files:**
- Modify: `apps/desktop/src/workbench/WorkbenchPage.tsx`
- Modify: `apps/desktop/src/workbench/WorkbenchPage.test.tsx`
- Modify: `apps/desktop/src/app/app.css`

**Interfaces:**
- Consumes: `setPluginLayoutLocked`（Task 2）。
- Consumes: `LayoutItem.locked`（Task 1）。
- Produces: 网格 item 的 `static` 与 `locked` 双向映射。
- Produces: 标题栏锁定、垃圾桶与 4 px 锁定拖动反馈。

- [ ] **Step 1: 改写 Workbench 失败测试以表达新交互**

删除或改写所有依赖“编辑布局”、卡片菜单、设置入口和快速入口的旧测试。先在测试文件中加入明确的 UI helper：

```ts
async function addJsonPlugin() {
  await userEvent.click(await screen.findByRole("button", { name: "打开插件库" }));
  await userEvent.click(screen.getByRole("button", { name: "添加 JSON 工具" }));
  await userEvent.click(screen.getByRole("button", { name: "关闭插件库" }));
}
```

再增加：

```ts
it("按卡片锁定状态配置网格并只使用标题栏拖动", async () => {
  render(<WorkbenchPage platform={bridge()} />);
  await addJsonPlugin();

  expect(gridLayoutProps.current?.isDraggable).toBe(true);
  expect(gridLayoutProps.current?.isResizable).toBe(true);
  expect(gridLayoutProps.current?.draggableHandle).toBe(".plugin-card__drag-zone");
  expect(gridLayoutProps.current?.layout).toEqual([
    expect.objectContaining({ i: "json-tools-main", static: false }),
  ]);
});

it("锁定卡片后禁止移动和缩放并持久化", async () => {
  const saveAppState = vi.fn(async () => undefined);
  render(<WorkbenchPage platform={bridge({ saveAppState })} />);
  await addJsonPlugin();
  await userEvent.click(screen.getByRole("button", { name: "锁定 JSON 工具" }));
  expect(gridLayoutProps.current?.layout).toEqual([
    expect.objectContaining({ i: "json-tools-main", static: true }),
  ]);
  expect(getLatestSavedState(saveAppState).layout[0].locked).toBe(true);
});

it("锁定标题栏拖动超过阈值只触发锁图标反馈", async () => {
  render(<WorkbenchPage platform={bridge()} />);
  await addJsonPlugin();
  await userEvent.click(screen.getByRole("button", { name: "锁定 JSON 工具" }));
  const zone = screen.getByTestId("json-tools-main-drag-zone");
  fireEvent.pointerDown(zone, { clientX: 10, clientY: 10 });
  fireEvent.pointerMove(zone, { clientX: 15, clientY: 10 });
  expect(screen.getByRole("button", { name: "解锁 JSON 工具" }))
    .toHaveClass("icon-button--lock-feedback");
});

it("不再渲染全局编辑、设置、卡片菜单和快速入口", async () => {
  render(<WorkbenchPage platform={bridge()} />);
  expect(screen.queryByRole("button", { name: /布局编辑/ })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "打开设置" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "打开快速入口" })).not.toBeInTheDocument();
});
```

- [ ] **Step 2: 运行 Workbench 测试并确认失败**

Run: `npm run test --workspace appsdesktop -- --run src/workbench/WorkbenchPage.test.tsx`

Expected: FAIL；旧全局模式仍存在，新锁定按钮和 static 映射不存在。

- [ ] **Step 3: 实现网格映射和锁定切换**

扩展内部网格类型并显式转换：

```ts
type GridLayoutItem = {
  i: string;
  x: number;
  y: number;
  w: number;
  h: number;
  minW: number;
  minH: number;
  maxW?: number;
  maxH?: number;
  static?: boolean;
};

function toGridLayout(layout: LayoutItem[]): GridLayoutItem[] {
  return layout.map(({ instanceId, locked, ...item }) => ({
    i: instanceId,
    ...item,
    static: locked,
  }));
}

function fromGridLayout(layout: readonly GridLayoutItem[]): LayoutItem[] {
  return layout.map(({ i, static: locked = false, ...item }) => ({
    instanceId: i,
    ...item,
    locked,
  }));
}
```

移除 `editingLayout`，网格始终设置 `isDraggable` 与 `isResizable`，依赖 item `static` 控制单卡片行为。`draggableHandle` 改为 `.plugin-card__drag-zone`。

- [ ] **Step 4: 实现标题栏图标和锁定拖动反馈**

从 `lucide-react` 导入 `Lock`、`Unlock`、`Trash2`，从 React 导入 `type PointerEvent as ReactPointerEvent`。

加入手势引用与反馈状态：

```ts
const lockedGestureRef = useRef<{
  instanceId: string;
  startX: number;
  startY: number;
  triggered: boolean;
} | null>(null);
const [lockFeedbackInstanceId, setLockFeedbackInstanceId] = useState<string | null>(null);

function handleLockedPointerMove(event: ReactPointerEvent<HTMLElement>) {
  const gesture = lockedGestureRef.current;
  if (!gesture || gesture.triggered) return;
  const distance = Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY);
  if (distance < 4) return;
  gesture.triggered = true;
  setLockFeedbackInstanceId(gesture.instanceId);
}

function handleLockedPointerDown(
  event: ReactPointerEvent<HTMLElement>,
  instanceId: string,
  locked: boolean,
) {
  if (!locked || event.button !== 0) return;
  event.currentTarget.setPointerCapture(event.pointerId);
  lockedGestureRef.current = {
    instanceId,
    startX: event.clientX,
    startY: event.clientY,
    triggered: false,
  };
}

function handleLockedPointerEnd(event: ReactPointerEvent<HTMLElement>) {
  if (event.currentTarget.hasPointerCapture(event.pointerId)) {
    event.currentTarget.releasePointerCapture(event.pointerId);
  }
  lockedGestureRef.current = null;
}
```

标题与按钮必须是同级区域，只有标题容器带拖动 handle 类：

```tsx
<div
  className={`plugin-card__drag-zone ${layout.locked
    ? "plugin-card__drag-zone--locked"
    : "plugin-card__drag-zone--unlocked"}`}
  data-testid={`${instance.instanceId}-drag-zone`}
  onPointerCancel={handleLockedPointerEnd}
  onPointerDown={(event) =>
    handleLockedPointerDown(event, instance.instanceId, layout.locked)}
  onPointerMove={handleLockedPointerMove}
  onPointerUp={handleLockedPointerEnd}
>
  <p className="plugin-card__eyebrow">{manifest.name}</p>
  <h2>{instance.title}</h2>
</div>
<div className="plugin-card__actions">{/* 锁定和移除按钮 */}</div>
```

标题栏操作按顺序渲染：

```tsx
<button
  aria-label={`${layout.locked ? "解锁" : "锁定"} ${instance.title}`}
  className={`icon-button ${lockFeedbackInstanceId === instance.instanceId
    ? "icon-button--lock-feedback"
    : ""}`}
  onAnimationEnd={() => setLockFeedbackInstanceId(null)}
  onClick={() => handleTogglePluginLock(instance.instanceId, !layout.locked)}
  title={layout.locked ? "解锁插件" : "锁定插件"}
  type="button"
>
  {layout.locked ? <Lock aria-hidden="true" size={16} /> : <Unlock aria-hidden="true" size={16} />}
</button>
<button
  aria-label={`从工作台移除 ${instance.title}`}
  className="icon-button"
  onClick={() => handleRemovePlugin(instance.instanceId)}
  title="从工作台移除"
  type="button"
>
  <Trash2 aria-hidden="true" size={16} />
</button>
```

- [ ] **Step 5: 删除失效入口与状态**

从 `WorkbenchPage.tsx` 删除：

- `editingLayout`、`settingsOpen`、`quickActionsOpen`、`openMenuInstanceId`。
- SettingsDialog 挂载和打开设置逻辑。
- `Command+E` 与 `Command+,`。
- 卡片省略号菜单。
- 整个 `.quick-entry` JSX。
- `dragCancelSelector` 和网格上的 `draggableCancel`；`draggableHandle` 已把拖动范围收窄到标题容器，正文、输入框、输出框和按钮自然不再启动拖动。

保留 SettingsDialog 文件和 `resetLayout` 核心函数，不做无关删除。

- [ ] **Step 6: 添加最小 CSS**

```css
.plugin-card__drag-zone {
  min-width: 0;
  flex: 1;
}

.plugin-card__drag-zone--unlocked {
  cursor: grab;
}

.plugin-card__drag-zone--unlocked:active {
  cursor: grabbing;
}

.plugin-card__drag-zone--locked {
  cursor: default;
}

@keyframes lock-feedback {
  0%, 100% { color: inherit; transform: scale(1); }
  25%, 75% { color: #b97928; transform: scale(1.12); }
}

.icon-button--lock-feedback {
  animation: lock-feedback 600ms ease-in-out;
}
```

删除只服务于 quick entry、全局 editing 和卡片菜单的 CSS；不要清理其他历史样式。

- [ ] **Step 7: 运行 Workbench 测试与桌面构建**

Run: `npm run test --workspace appsdesktop -- --run src/workbench/WorkbenchPage.test.tsx`

Expected: PASS。

Run: `npm run build --workspace appsdesktop`

Expected: PASS。

- [ ] **Step 8: 提交工作台交互**

```bash
git add apps/desktop/src/workbench/WorkbenchPage.tsx apps/desktop/src/workbench/WorkbenchPage.test.tsx apps/desktop/src/app/app.css
git commit -m "feat: replace layout editing with card locks"
```

---

### Task 4: 健康提醒紧凑布局与可见权限状态

**Files:**
- Modify: `apps/desktop/src/plugins/health/HealthReminderPlugin.tsx`
- Modify: `apps/desktop/src/plugins/health/HealthReminderPlugin.test.tsx`
- Modify: `apps/desktop/src/app/app.css`

**Interfaces:**
- Produces: `HealthReminderPluginProps.notificationRuntimeError?: string | null`。
- Consumes: 现有 `PlatformBridge.getNotificationPermissionStatus()` 与 `requestNotificationPermission()`。

- [ ] **Step 1: 写布局、立即删除和权限异常失败测试**

```tsx
it("使用顶部摘要和两行规则且不显示提醒规则标题", async () => {
  render(<HealthReminderPlugin platform={bridge()} rules={[intervalRule()]} onRulesChange={vi.fn()} />);
  expect(await screen.findByText(/1 条已启用/)).toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "提醒规则" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "编辑 站起来" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "删除 站起来" })).toBeInTheDocument();
});

it("删除规则立即生效且不出现二次确认", async () => {
  const onRulesChange = vi.fn();
  render(<HealthReminderPlugin platform={bridge()} rules={[intervalRule()]} onRulesChange={onRulesChange} />);
  await userEvent.click(screen.getByRole("button", { name: "删除 站起来" }));
  expect(onRulesChange).toHaveBeenCalledWith([]);
  expect(screen.queryByText("确认删除")).not.toBeInTheDocument();
});

it("权限查询失败时显示可见错误", async () => {
  render(<HealthReminderPlugin
    platform={bridge({ getNotificationPermissionStatus: vi.fn(async () => { throw new Error("query failed"); }) })}
    rules={[]}
    onRulesChange={vi.fn()}
  />);
  expect(await screen.findByText("无法读取通知权限，请重试")).toBeInTheDocument();
});
```

- [ ] **Step 2: 运行健康插件测试并确认失败**

Run: `npm run test --workspace appsdesktop -- --run src/plugins/health/HealthReminderPlugin.test.tsx`

Expected: FAIL；旧概览、文字按钮和二次确认仍存在，权限查询异常未捕获。

- [ ] **Step 3: 实现紧凑布局和图标操作**

从 `lucide-react` 导入 `Pencil` 与 `Trash2`。

删除 `pendingDeleteRuleId`。顶部摘要使用：

```tsx
<div className="health-reminder__toolbar">
  <span>
    {enabledCount} 条已启用 · {nextRule ? `下一条 ${formatNextTriggerAt(nextRule.nextTriggerAt)}` : "暂无下一条"}
  </span>
  <button className="secondary-button" onClick={openCreateEditor} type="button">
    新增提醒
  </button>
</div>
```

规则第二行使用：

```tsx
<div className="health-reminder__rule-footer">
  <span>下次触发：{formatNextTriggerAt(rule.nextTriggerAt)}</span>
  <div className="health-reminder__rule-actions">
    <button aria-label={`编辑 ${rule.title}`} className="icon-button" onClick={() => openEditEditor(rule)} title="编辑" type="button">
      <Pencil aria-hidden="true" size={15} />
    </button>
    <button aria-label={`删除 ${rule.title}`} className="icon-button" onClick={() => handleDeleteRule(rule.id)} title="删除" type="button">
      <Trash2 aria-hidden="true" size={15} />
    </button>
  </div>
</div>
```

- [ ] **Step 4: 实现权限查询 error 状态与运行时错误 prop**

```ts
type HealthReminderPluginProps = {
  rules: HealthReminderRule[];
  onRulesChange: (rules: HealthReminderRule[]) => void;
  platform: PlatformBridge;
  notificationRuntimeError?: string | null;
};

const [permissionLoadError, setPermissionLoadError] = useState(false);

useEffect(() => {
  let disposed = false;
  void platform.getNotificationPermissionStatus()
    .then((status) => {
      if (!disposed) {
        setNotificationPermissionStatus(status);
        setPermissionLoadError(false);
      }
    })
    .catch(() => {
      if (!disposed) setPermissionLoadError(true);
    });
  return () => { disposed = true; };
}, [platform]);
```

优先显示权限查询错误，其次显示 denied/prompt，最后显示 `notificationRuntimeError`；granted 且无运行时错误时不显示警告。

- [ ] **Step 5: 收紧健康提醒 CSS**

让工具行和 rule footer 使用 `display:flex; justify-content:space-between; align-items:center`。删除旧独立 overview 网格和确认按钮专用布局，只修改健康提醒相关选择器。

- [ ] **Step 6: 运行健康插件测试**

Run: `npm run test --workspace appsdesktop -- --run src/plugins/health/HealthReminderPlugin.test.tsx`

Expected: PASS。

- [ ] **Step 7: 提交健康提醒布局**

```bash
git add apps/desktop/src/plugins/health/HealthReminderPlugin.tsx apps/desktop/src/plugins/health/HealthReminderPlugin.test.tsx apps/desktop/src/app/app.css
git commit -m "feat: compact health reminder controls"
```

---

### Task 5: JSON 自动复制与插件内 Toast

**Files:**
- Modify: `apps/desktop/src/plugins/json/JsonToolsPlugin.tsx`
- Modify: `apps/desktop/src/plugins/json/JsonToolsPlugin.test.tsx`
- Modify: `apps/desktop/src/workbench/WorkbenchPage.test.tsx`
- Modify: `apps/desktop/src/app/app.css`

**Interfaces:**
- Consumes: `PlatformBridge.writeClipboard(text: string): Promise<void>`。
- Produces: 组件内部 `JsonToast`，不依赖 Workbench 全局 Toast。

- [ ] **Step 1: 写成功、复制失败和竞态失败测试**

```tsx
it("格式化成功后更新输出并自动复制", async () => {
  const writeClipboard = vi.fn(async () => undefined);
  render(<JsonToolsPlugin platform={bridge({ writeClipboard })} />);
  await userEvent.type(screen.getByLabelText("JSON 输入"), '{"name":"pwc"}');
  await userEvent.click(screen.getByRole("button", { name: "格式化" }));
  expect(screen.getByLabelText("JSON 输出")).toHaveValue('{\n  "name": "pwc"\n}');
  expect(writeClipboard).toHaveBeenCalledWith('{\n  "name": "pwc"\n}');
  expect(screen.getByRole("status")).toHaveTextContent("已格式化并复制");
  expect(screen.queryByRole("button", { name: "复制输出" })).not.toBeInTheDocument();
});

it("复制失败仍保留新输出并提示失败", async () => {
  render(<JsonToolsPlugin platform={bridge({ writeClipboard: vi.fn(async () => { throw new Error("denied"); }) })} />);
  await userEvent.type(screen.getByLabelText("JSON 输入"), "[1, 2]");
  await userEvent.click(screen.getByRole("button", { name: "压缩" }));
  expect(screen.getByLabelText("JSON 输出")).toHaveValue("[1,2]");
  expect(screen.getByRole("status")).toHaveTextContent("已生成输出，但复制失败");
});

it("解析失败时保留上一份输出且不写剪贴板", async () => {
  const writeClipboard = vi.fn(async () => undefined);
  render(<JsonToolsPlugin platform={bridge({ writeClipboard })} />);
  await userEvent.type(screen.getByLabelText("JSON 输入"), "{}");
  await userEvent.click(screen.getByRole("button", { name: "格式化" }));
  await waitFor(() => expect(writeClipboard).toHaveBeenCalledTimes(1));
  await userEvent.clear(screen.getByLabelText("JSON 输入"));
  await userEvent.type(screen.getByLabelText("JSON 输入"), "{");
  await userEvent.click(screen.getByRole("button", { name: "压缩" }));
  expect(screen.getByLabelText("JSON 输出")).toHaveValue("{}");
  expect(writeClipboard).toHaveBeenCalledTimes(1);
});
```

另加一个 deferred Promise 测试：先触发格式化，再触发压缩；先完成压缩复制、后完成格式化复制，最终 Toast 必须仍是“已压缩并复制”。

- [ ] **Step 2: 运行 JSON 测试并确认失败**

Run: `npm run test --workspace appsdesktop -- --run src/plugins/json/JsonToolsPlugin.test.tsx`

Expected: FAIL；仍有复制按钮，转换没有自动复制。

- [ ] **Step 3: 实现有序异步转换**

```ts
type JsonToast = { kind: "success" | "error"; message: string; durationMs: number };

const [toast, setToast] = useState<JsonToast | null>(null);
const toastTimerRef = useRef<number | null>(null);
const actionSequenceRef = useRef(0);

function showToast(next: JsonToast) {
  if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
  setToast(next);
  toastTimerRef.current = window.setTimeout(() => setToast(null), next.durationMs);
}

async function handleTransform(
  transform: (value: string) => ReturnType<typeof formatJson>,
  successMessage: string,
  onSuccess?: () => void,
) {
  const result = transform(input);
  if (!result.ok) {
    setError(result.error);
    return;
  }

  const sequence = ++actionSequenceRef.current;
  setOutput(result.output);
  setError(null);
  onSuccess?.();

  try {
    await platform.writeClipboard(result.output);
    if (actionSequenceRef.current === sequence) {
      showToast({ kind: "success", message: successMessage, durationMs: 2000 });
    }
  } catch {
    if (actionSequenceRef.current === sequence) {
      showToast({ kind: "error", message: "已生成输出，但复制失败", durationMs: 3000 });
    }
  }
}
```

在 unmount effect 中清理 `toastTimerRef`。删除 `handleCopyOutput` 和“复制输出”按钮。

- [ ] **Step 4: 渲染插件内 Toast 并添加样式**

把 `.json-tools` 设为 `position: relative`，Toast 使用 `.json-tools__toast` 绝对定位到右上角，不改变 panes 布局。

- [ ] **Step 5: 运行 JSON 与 Workbench 相关测试**

Run: `npm run test --workspace appsdesktop -- --run src/plugins/json/JsonToolsPlugin.test.tsx src/workbench/WorkbenchPage.test.tsx`

Expected: PASS；诊断计数仍在转换成功时增加，复制失败不撤销转换成功。

- [ ] **Step 6: 提交 JSON 改进**

```bash
git add apps/desktop/src/plugins/json apps/desktop/src/workbench/WorkbenchPage.test.tsx apps/desktop/src/app/app.css
git commit -m "feat: copy JSON transforms automatically"
```

---

### Task 6: 二维码文件选择与图片粘贴

**Files:**
- Modify: `apps/desktop/src/plugins/qr/QrCodePlugin.tsx`
- Modify: `apps/desktop/src/plugins/qr/QrCodePlugin.test.tsx`
- Modify: `apps/desktop/src/workbench/WorkbenchPage.test.tsx`
- Modify: `apps/desktop/src/app/app.css`

**Interfaces:**
- Consumes: 浏览器 `ClipboardEvent.clipboardData`，不新增 PlatformBridge API。
- Produces: `processDecodeFile(file: File | null, sourceName?: string): void`。

- [ ] **Step 1: 写文件名、粘贴、静默和按钮删除失败测试**

```tsx
it("选择文件后显示真实文件名且不显示原生文件状态", async () => {
  render(<QrCodePlugin platform={bridge()} />);
  await userEvent.click(screen.getByRole("button", { name: "解码" }));
  expect(screen.getByRole("button", { name: "选择图片" })).toBeInTheDocument();
  const input = screen.getByLabelText("选择二维码图片");
  await userEvent.upload(input, new File(["image"], "code.png", { type: "image/png" }));
  expect(await screen.findByText("code.png")).toBeInTheDocument();
  expect(screen.queryByText(/No file Selected/i)).not.toBeInTheDocument();
});

it("插件内粘贴图片时使用剪贴板来源", async () => {
  render(<QrCodePlugin platform={bridge()} />);
  await userEvent.click(screen.getByRole("button", { name: "解码" }));
  const plugin = screen.getByTestId("qr-plugin");
  fireEvent.paste(plugin, {
    clipboardData: {
      items: [{ kind: "file", type: "image/png", getAsFile: () => new File(["image"], "", { type: "image/png" }) }],
    },
  });
  expect(await screen.findByText("剪贴板图片")).toBeInTheDocument();
});

it("剪贴板没有图片时状态完全不变", async () => {
  render(<QrCodePlugin platform={bridge()} />);
  await userEvent.click(screen.getByRole("button", { name: "解码" }));
  const plugin = screen.getByTestId("qr-plugin");
  fireEvent.paste(plugin, { clipboardData: { items: [{ kind: "string", type: "text/plain" }] } });
  expect(screen.getByText("选择 PNG 或 JPEG 图片后，会在这里显示解码结果。")).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});
```

同时断言解码模式不存在“复制解码字符串”，生成模式仍存在“复制源字符串”。

- [ ] **Step 2: 运行二维码测试并确认失败**

Run: `npm run test --workspace appsdesktop -- --run src/plugins/qr/QrCodePlugin.test.tsx`

Expected: FAIL；文件 input 仍可见，粘贴未处理，复制解码按钮仍存在。

- [ ] **Step 3: 统一文件和剪贴板处理入口**

从 React 导入 `type ClipboardEvent as ReactClipboardEvent`。

```ts
function processDecodeFile(file: File | null, sourceName?: string) {
  if (!file) return;
  const displayName = sourceName ?? file.name;
  const currentSequence = decodeSequenceRef.current + 1;
  decodeSequenceRef.current = currentSequence;

  if (!isSupportedDecodeFile(file)) {
    setDecodedPreview(null);
    setDecodeResult(null);
    setDecodeError("请选择 PNG 或 JPEG 图片。");
    setDecodePending(false);
    return;
  }

  setDecodePending(true);
  setDecodedPreview(null);
  setDecodeResult(null);
  setDecodeError(null);

  void readImageData(file)
    .then(({ imageData, imageUrl }) => {
      if (decodeSequenceRef.current !== currentSequence) return;
      setDecodedPreview({ fileName: displayName, imageUrl });
      const result = decodeQrFromImageData(imageData);
      if (!result.ok) {
        setDecodeResult(null);
        setDecodeError(result.error);
        return;
      }
      setDecodeResult(result);
      setDecodeError(null);
      onDecodeSuccess?.();
    })
    .catch(() => {
      if (decodeSequenceRef.current !== currentSequence) return;
      setDecodedPreview(null);
      setDecodeResult(null);
      setDecodeError("图片无法读取");
    })
    .finally(() => {
      if (decodeSequenceRef.current === currentSequence) setDecodePending(false);
    });
}

function handlePaste(event: ReactClipboardEvent<HTMLDivElement>) {
  if (mode !== "decode") return;
  const imageItem = Array.from(event.clipboardData.items).find(
    (item) => item.kind === "file" && item.type.startsWith("image/"),
  );
  const file = imageItem?.getAsFile() ?? null;
  if (!file) return;
  event.preventDefault();
  processDecodeFile(file, "剪贴板图片");
}
```

在根节点添加 `data-testid="qr-plugin"` 和 `onPaste={handlePaste}`。选择文件调用 `processDecodeFile(file, file.name)`。

- [ ] **Step 4: 替换原生可见控件并删除解码复制按钮**

file input 视觉隐藏，由真实 `button` 和 ref 触发；不要用伪装成按钮的 `<label>`：

```tsx
<button
  className="secondary-button"
  onClick={() => decodeInputRef.current?.click()}
  type="button"
>
  选择图片
</button>
<input
  accept="image/png,image/jpeg"
  aria-label="选择二维码图片"
  className="qr-plugin__file-input-visually-hidden"
  id={decodeInputId}
  onChange={handleFileChange}
  ref={decodeInputRef}
  tabIndex={-1}
  type="file"
/>
<span className="qr-plugin__source-name">{decodedPreview?.fileName ?? "尚未选择图片"}</span>
```

在组件内声明 `const decodeInputRef = useRef<HTMLInputElement | null>(null)`；隐藏 input 不进入键盘 Tab 顺序，键盘用户通过可见按钮打开选择器。

操作区只在生成模式渲染“复制源字符串”；解码结果保留 readOnly textarea。

- [ ] **Step 5: 运行二维码与 Workbench 测试**

Run: `npm run test --workspace appsdesktop -- --run src/plugins/qr/QrCodePlugin.test.tsx src/workbench/WorkbenchPage.test.tsx`

Expected: PASS。

- [ ] **Step 6: 提交二维码改进**

```bash
git add apps/desktop/src/plugins/qr apps/desktop/src/workbench/WorkbenchPage.test.tsx apps/desktop/src/app/app.css
git commit -m "feat: paste QR images for decoding"
```

---

### Task 7: 真实通知诊断与最小根因修复

**Files:**
- Modify: `apps/desktop/src/app/platform.ts`，仅当诊断定位到平台桥接。
- Modify: `apps/desktop/src/app/platform.test.ts`，覆盖最终确认的根因分支。
- Modify: `apps/desktop/src/workbench/WorkbenchPage.tsx`
- Modify: `apps/desktop/src/workbench/WorkbenchPage.test.tsx`
- Modify: `apps/desktop/src/plugins/health/HealthReminderPlugin.tsx`
- Modify: `apps/desktop/src/plugins/health/HealthReminderPlugin.test.tsx`
- Modify: `apps/desktop/src-tauri/capabilities/default.json`，仅当诊断定位到 capability。

**Interfaces:**
- Consumes: `HealthReminderPluginProps.notificationRuntimeError`（Task 4）。
- Produces: 真实 `.app` 的可见授权、发送失败状态和前台通知证据。
- Stop condition: 如果前台通知成功但最小化或隐藏失败且证据指向 WebView 计时器，停止本任务并先修订 spec。

- [ ] **Step 1: 构建未修改通知路径的诊断基线**

Run: `npm run tauri --workspace appsdesktop -- build`

Expected: 生成 `apps/desktop/src-tauri/target/release/bundle/macos/Personal Work Console.app` 或已完成品牌任务时的 `花生桌面.app`。

用当前实现创建并启用 1 分钟提醒，记录以下五项到本任务工作记录：`nextTriggerAt`、due 检查、权限查询结果、发送调用结果、macOS 通知设置条目。任何一项没有证据时不得进入修复。

使用同一状态文件在到期前后各读取一次：

```bash
STATE_FILE="$HOME/Library/Application Support/com.personalworkconsole.desktop/app-state.json"
node -e 'const fs=require("fs"); const s=JSON.parse(fs.readFileSync(process.argv[1],"utf8")); console.log(JSON.stringify({rules:s.healthReminderRules,diagnostics:s.diagnostics},null,2))' "$STATE_FILE"
```

判断规则固定如下：

- `nextTriggerAt` 未到期：不是发送失败，修正测试步骤后重新等待。
- 到期后 `lastTriggeredAt` 和下一次时间更新：due 检查已执行。
- `notificationPermissionFailures` 增加：失败位于权限或发送边界。
- `healthNotificationsSent` 增加但系统没有条目或通知：平台桥接把失败误判为成功。
- 两个计数都不变且时间不更新：失败位于调度检查之前。

- [ ] **Step 2: 写发送失败可见化的失败测试**

```tsx
it("通知发送失败时健康插件显示运行时错误", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-07-10T10:00:00.000Z"));
  const initialState = stateWithIntervalReminder({ nextTriggerAt: "2026-07-10T10:00:30.000Z" });
  render(<WorkbenchPage platform={bridge({
    loadAppState: vi.fn(async () => initialState),
    sendDesktopNotification: vi.fn(async () => { throw new Error("native send failed"); }),
  })} />);
  await act(async () => vi.advanceTimersByTimeAsync(30_000));
  expect(screen.getByText("提醒已到期，但通知发送失败，请检查系统通知权限")).toBeInTheDocument();
  vi.useRealTimers();
});
```

- [ ] **Step 3: 实现非持久化运行时错误**

在 Workbench 中加入：

```ts
const [healthNotificationError, setHealthNotificationError] = useState<string | null>(null);
```

发送成功时 `setHealthNotificationError(null)`；发送 catch 时设置：

```ts
setHealthNotificationError("提醒已到期，但通知发送失败，请检查系统通知权限");
```

把该值传给每个健康提醒组件。不得写入 `AppState`。

- [ ] **Step 4: 根据第一处失败边界选择且只选择一个最小修复**

**Capability 失败：** 如果系统调用被 ACL 拒绝，只增加错误中明确点名的 command 权限。错误为 `notify` 时使用：

```json
"permissions": [
  "core:default",
  "clipboard-manager:allow-write-text",
  "notification:allow-is-permission-granted",
  "notification:allow-notify"
]
```

错误为 `request_permission` 时把最后一项改为 `notification:allow-request-permission`。不得同时增加两个未被调用的权限，也不得仅因官方示例使用 `notification:default` 就授予整组通知命令。

重新构建并验证；成功后不得同时重写调度器。

**权限状态失败：** 如果 capability 没有报错但状态解析错误，只修改 `getNotificationPermissionStatus` / `requestNotificationPermission`，并为实际错误返回增加对应单测；不得同时修改轮询间隔。

**发送路径失败：** 如果权限为 granted 且 send 调用抛错，只修改 `sendDesktopNotification`，保留原有 `PlatformBridge` 签名，并用 `platform.test.ts` 复现同一错误。

每次只应用一个分支并重新运行打包 `.app`。如果该分支没有改变失败边界，撤回该实验变更，记录新证据后形成单一新假设；不得叠加猜测性修复。

- [ ] **Step 5: 运行通知自动化测试**

Run: `npm run test --workspace appsdesktop -- --run src/app/platform.test.ts src/plugins/health/HealthReminderPlugin.test.tsx src/workbench/WorkbenchPage.test.tsx`

Expected: PASS；权限查询异常和发送失败都有可见分支。

- [ ] **Step 6: 验证真实 `.app` 生命周期**

依次人工执行并记录：

1. 首次点击“开启通知”，系统设置出现应用条目。
2. 前台等待 1 分钟，收到通知。
3. 最小化后等待 1 分钟，收到通知。
4. 隐藏后等待 1 分钟，收到通知。
5. 完全退出后等待超过 1 分钟，不收到通知。

Expected: 五项全部符合。若第 2 项通过而第 3 或 4 项失败并定位到计时器暂停，立即停止并回到 spec 评审，不提交 Rust 调度器。

- [ ] **Step 7: 提交通知根因修复**

只暂存诊断证明需要的文件：

```bash
git add apps/desktop/src/app/platform.ts apps/desktop/src/app/platform.test.ts apps/desktop/src/workbench/WorkbenchPage.tsx apps/desktop/src/workbench/WorkbenchPage.test.tsx apps/desktop/src/plugins/health/HealthReminderPlugin.tsx apps/desktop/src/plugins/health/HealthReminderPlugin.test.tsx apps/desktop/src-tauri/capabilities/default.json
git commit -m "fix: restore native health notifications"
```

如果 capability 未修改，`git add` 时省略该文件。

---

### Task 7B.1: Rust 提醒时间引擎

**Files:**
- Create: `apps/desktop/src-tauri/src/health_scheduler.rs`
- Modify: `apps/desktop/src-tauri/Cargo.toml`
- Modify: `apps/desktop/src-tauri/Cargo.lock`

**Interfaces:**
- Consumes: 前端 `HealthReminderRule` 的现有 camelCase JSON 字段。
- Produces: `HealthReminderRule`、`SchedulerRuntime`、`calculate_next_trigger_at`、`advance_runtime`，供 Task 7B.2 的线程外壳调用。

- [ ] **Step 1: 声明直接依赖并写失败的纯逻辑测试**

在 `Cargo.toml` 只增加：

```toml
chrono = { version = "0.4", features = ["serde"] }
serde = { version = "1", features = ["derive"] }
serde_json = "1"
```

创建 `health_scheduler.rs`，在 `#[cfg(test)]` 中先写以下断言；此时尚不定义生产函数，让红灯明确指向缺少 `calculate_next_trigger_at` 和 `advance_runtime`：

```rust
fn parse(value: &str) -> DateTime<Utc> {
    DateTime::parse_from_rfc3339(value).unwrap().with_timezone(&Utc)
}

fn interval_rule(next_trigger_at: &str) -> HealthReminderRule {
    HealthReminderRule {
        id: "rule-1".into(),
        plugin_instance_id: "health-reminder-main".into(),
        enabled: true,
        mode: ReminderMode::Interval,
        title: "站起来".into(),
        message: "喝水走动".into(),
        interval_minutes: Some(1),
        fixed_time: None,
        last_triggered_at: None,
        next_trigger_at: Some(next_trigger_at.into()),
        created_at: "2026-07-11T09:00:00.000Z".into(),
        updated_at: "2026-07-11T09:00:00.000Z".into(),
    }
}

fn runtime_with(rule: HealthReminderRule) -> SchedulerRuntime {
    SchedulerRuntime { version: 1, rules: vec![rule], ..Default::default() }
}
```

```rust
#[test]
fn due_interval_rule_sends_once_and_moves_forward() {
    let now = parse("2026-07-11T10:00:00Z");
    let mut runtime = runtime_with(interval_rule("2026-07-11T09:59:59Z"));
    let mut sent = Vec::new();

    advance_runtime(
        &mut runtime,
        parse("2026-07-11T09:59:59Z"),
        now,
        |rule| { sent.push(rule.id.clone()); Ok(()) },
    );

    assert_eq!(sent, ["rule-1"]);
    assert_eq!(runtime.notifications_sent_delta, 1);
    assert_eq!(runtime.rules[0].last_triggered_at.as_deref(), Some("2026-07-11T10:00:00.000Z"));
    assert_eq!(runtime.rules[0].next_trigger_at.as_deref(), Some("2026-07-11T10:01:00.000Z"));
}

#[test]
fn wake_after_gap_skips_missed_notification() {
    let now = parse("2026-07-11T10:05:00Z");
    let mut runtime = runtime_with(interval_rule("2026-07-11T10:01:00Z"));
    let mut send_count = 0;

    advance_runtime(
        &mut runtime,
        parse("2026-07-11T10:00:00Z"),
        now,
        |_| { send_count += 1; Ok(()) },
    );

    assert_eq!(send_count, 0);
    assert_eq!(runtime.rules[0].last_triggered_at, None);
    assert_eq!(runtime.rules[0].next_trigger_at.as_deref(), Some("2026-07-11T10:06:00.000Z"));
}
```

继续加入这些分支测试：

```rust
#[test]
fn failed_send_is_counted_and_still_moves_forward() {
    let now = parse("2026-07-11T10:00:00Z");
    let mut runtime = runtime_with(interval_rule("2026-07-11T09:59:59Z"));
    advance_runtime(&mut runtime, parse("2026-07-11T09:59:59Z"), now, |_| Err("denied".into()));
    assert_eq!(runtime.notification_failures_delta, 1);
    assert_eq!(runtime.runtime_error.as_deref(), Some("denied"));
    assert_eq!(runtime.rules[0].next_trigger_at.as_deref(), Some("2026-07-11T10:01:00.000Z"));
}

#[test]
fn due_rules_are_independent_and_disabled_rules_do_not_send() {
    let now = parse("2026-07-11T10:00:00Z");
    let mut second = interval_rule("2026-07-11T09:59:59Z");
    second.id = "rule-2".into();
    let mut disabled = interval_rule("2026-07-11T09:59:59Z");
    disabled.id = "rule-3".into();
    disabled.enabled = false;
    let mut runtime = SchedulerRuntime {
        version: 1,
        rules: vec![interval_rule("2026-07-11T09:59:59Z"), second, disabled],
        ..Default::default()
    };
    let mut attempted = Vec::new();
    advance_runtime(&mut runtime, parse("2026-07-11T09:59:59Z"), now, |rule| {
        attempted.push(rule.id.clone());
        if rule.id == "rule-1" { Err("first failed".into()) } else { Ok(()) }
    });
    assert_eq!(attempted, ["rule-1", "rule-2"]);
    assert_eq!((runtime.notifications_sent_delta, runtime.notification_failures_delta), (1, 1));
}

#[test]
fn invalid_schedule_is_rejected() {
    let now = parse("2026-07-11T10:00:00Z");
    let mut invalid_interval = interval_rule("2026-07-11T10:01:00Z");
    invalid_interval.interval_minutes = Some(0);
    assert!(calculate_next_trigger_at(&invalid_interval, now).is_err());
    invalid_interval.mode = ReminderMode::FixedTime;
    invalid_interval.interval_minutes = None;
    invalid_interval.fixed_time = Some("25:99".into());
    assert!(calculate_next_trigger_at(&invalid_interval, now).is_err());
}

#[test]
fn fixed_time_result_is_strictly_in_the_future() {
    use chrono::Timelike;
    let now = Utc::now();
    let local_now = now.with_timezone(&chrono::Local);
    let mut rule = interval_rule(&format_utc(now));
    rule.mode = ReminderMode::FixedTime;
    rule.interval_minutes = None;
    rule.fixed_time = Some(format!("{:02}:{:02}", local_now.hour(), local_now.minute()));
    let next = parse(&calculate_next_trigger_at(&rule, now).unwrap().unwrap());
    assert!(next > now);
    assert_eq!(next.with_timezone(&chrono::Local).time().hour(), local_now.hour());
    assert_eq!(next.with_timezone(&chrono::Local).time().minute(), local_now.minute());
}
```

把本地时间候选选择拆成 `select_future_local_candidate` 纯 helper，并加入：

```rust
#[test]
fn local_time_candidate_handles_missing_and_ambiguous_times() {
    use chrono::{FixedOffset, LocalResult, TimeZone};
    let now = parse("2026-11-01T05:30:00Z");
    assert!(select_future_local_candidate::<FixedOffset>(LocalResult::None, now).is_none());

    let offset = FixedOffset::east_opt(0).unwrap();
    let first = offset.with_ymd_and_hms(2026, 11, 1, 5, 0, 0).single().unwrap();
    let second = offset.with_ymd_and_hms(2026, 11, 1, 6, 0, 0).single().unwrap();
    assert_eq!(
        select_future_local_candidate(LocalResult::Ambiguous(first, second), now),
        Some(second.with_timezone(&Utc)),
    );
}
```

- [ ] **Step 2: 运行 Rust 测试并确认失败**

Run: `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml health_scheduler`

Expected: FAIL，编译错误明确指出 `calculate_next_trigger_at` / `advance_runtime` 尚未定义。

- [ ] **Step 3: 实现最小时间计算与单轮推进**

先声明与前端 JSON 一一对应的类型：

```rust
#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub(crate) enum ReminderMode { Interval, FixedTime }

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct HealthReminderRule {
    pub id: String,
    pub plugin_instance_id: String,
    pub enabled: bool,
    pub mode: ReminderMode,
    pub title: String,
    pub message: String,
    pub interval_minutes: Option<i64>,
    pub fixed_time: Option<String>,
    pub last_triggered_at: Option<String>,
    pub next_trigger_at: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Default)]
pub(crate) struct SchedulerRuntime {
    pub version: u64,
    pub rules: Vec<HealthReminderRule>,
    pub notifications_sent_delta: u64,
    pub notification_failures_delta: u64,
    pub runtime_error: Option<String>,
}
```

再实现固定规则：

```rust
const SUSPEND_GAP_SECONDS: i64 = 10;

fn format_utc(value: DateTime<Utc>) -> String {
    value.to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

fn is_due(rule: &HealthReminderRule, now: DateTime<Utc>) -> bool {
    rule.enabled
        && rule.next_trigger_at.as_deref().and_then(|value| {
            DateTime::parse_from_rfc3339(value).ok().map(|time| time.with_timezone(&Utc) <= now)
        }).unwrap_or(false)
}
```

间隔规则使用 `now + chrono::Duration::minutes(interval)`；固定时间使用 `chrono::Local`、`NaiveTime::parse_from_str("%H:%M")` 和最多未来三天搜索。实现 `select_future_local_candidate<Tz: TimeZone>(result: LocalResult<DateTime<Tz>>, now: DateTime<Utc>) -> Option<DateTime<Utc>>`：`Single` 只返回严格未来值，`Ambiguous` 返回两个候选中严格晚于 `now` 的最早值，`None` 返回 `None` 让调用方继续下一天。

`advance_runtime` 固定顺序：

1. `now - previous_check_at > 10 秒`：所有 overdue 规则只重算 `nextTriggerAt`，不修改 `lastTriggeredAt`，不调用 send。
2. 正常连续检查：逐条调用 send；成功增加成功增量并清除旧错误，失败增加失败增量并保存错误。
3. 成功或失败都写 `lastTriggeredAt = now`、`updatedAt = now`，并基于 `now` 推进下一次时间。

- [ ] **Step 4: 运行纯逻辑与全部 Rust 测试**

Run: `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml health_scheduler`

Expected: 新增调度测试全部 PASS。

Run: `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml`

Expected: 原有 4 项存储测试与新增调度测试全部 PASS。

- [ ] **Step 5: 提交纯时间引擎**

```bash
git add apps/desktop/src-tauri/Cargo.toml apps/desktop/src-tauri/Cargo.lock apps/desktop/src-tauri/src/health_scheduler.rs
git commit -m "feat: add native reminder engine"
```

---

### Task 7B.2: Rust 调度线程与 Tauri commands

**Files:**
- Modify: `apps/desktop/src-tauri/src/health_scheduler.rs`
- Modify: `apps/desktop/src-tauri/src/lib.rs`

**Interfaces:**
- Consumes: Task 7B.1 的 `SchedulerRuntime` 和 `advance_runtime`。
- Produces: `SchedulerHandle::sync_rules`、`take_snapshot`、`clear_runtime_error`，以及 `sync_health_reminder_rules`、`take_health_reminder_runtime_snapshot`、`clear_health_reminder_runtime_error` commands。

- [ ] **Step 1: 写线程状态与快照消费失败测试**

增加可序列化快照和 command：

```rust
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct HealthReminderRuntimeSnapshot {
    version: u64,
    rules: Vec<HealthReminderRule>,
    notifications_sent_delta: u64,
    notification_failures_delta: u64,
    runtime_error: Option<String>,
}

enum SchedulerCommand {
    Replace {
        version: u64,
        rules: Vec<HealthReminderRule>,
        acknowledged: std::sync::mpsc::SyncSender<Result<(), String>>,
    },
    ClearError {
        acknowledged: std::sync::mpsc::SyncSender<Result<(), String>>,
    },
}
```

先写测试并让未实现 API 失败：

```rust
fn test_handle(mut runtime: SchedulerRuntime) -> SchedulerHandle {
    let (sender, _receiver) = std::sync::mpsc::channel();
    runtime.version = 1;
    SchedulerHandle {
        sender,
        runtime: std::sync::Arc::new(std::sync::Mutex::new(runtime)),
    }
}

fn runtime_with_counters(sent: u64, failed: u64) -> SchedulerRuntime {
    SchedulerRuntime {
        version: 1,
        notifications_sent_delta: sent,
        notification_failures_delta: failed,
        ..Default::default()
    }
}

#[test]
fn taking_snapshot_consumes_diagnostics_once() {
    let handle = test_handle(runtime_with_counters(2, 1));
    let first = handle.take_snapshot().expect("首次快照应成功");
    let second = handle.take_snapshot().expect("第二次快照应成功");
    assert_eq!((first.notifications_sent_delta, first.notification_failures_delta), (2, 1));
    assert_eq!((second.notifications_sent_delta, second.notification_failures_delta), (0, 0));
}

#[test]
fn invalid_rule_json_does_not_replace_current_runtime() {
    let handle = test_handle(runtime_with(interval_rule("2026-07-11T10:01:00Z")));
    assert!(handle.sync_rules_json(2, "{bad").is_err());
    assert_eq!(handle.take_snapshot().unwrap().version, 1);
}

#[test]
fn replace_and_clear_commands_mutate_only_intended_runtime_fields() {
    let mut runtime = runtime_with(interval_rule("2026-07-11T10:01:00Z"));
    runtime.runtime_error = Some("denied".into());
    runtime.notifications_sent_delta = 2;
    let mut replacement = interval_rule("2026-07-11T11:01:00Z");
    replacement.title = "新标题".into();
    let (replace_tx, replace_rx) = std::sync::mpsc::sync_channel(1);
    process_command(&mut runtime, SchedulerCommand::Replace {
        version: 2,
        rules: vec![replacement],
        acknowledged: replace_tx,
    });
    assert_eq!(replace_rx.recv().unwrap(), Ok(()));
    assert_eq!(runtime.version, 2);
    assert_eq!(runtime.rules[0].title, "新标题");
    assert_eq!(runtime.notifications_sent_delta, 2);
    assert_eq!(runtime.runtime_error.as_deref(), Some("denied"));

    let (clear_tx, clear_rx) = std::sync::mpsc::sync_channel(1);
    process_command(&mut runtime, SchedulerCommand::ClearError { acknowledged: clear_tx });
    assert_eq!(clear_rx.recv().unwrap(), Ok(()));
    assert_eq!(runtime.runtime_error, None);
    assert_eq!(runtime.version, 2);
}
```

- [ ] **Step 2: 运行测试并确认失败**

Run: `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml health_scheduler`

Expected: FAIL，缺少 `SchedulerHandle` 与快照消费实现。

- [ ] **Step 3: 实现 managed handle 和线程**

`SchedulerHandle` 只包含：

```rust
#[derive(Clone)]
pub(crate) struct SchedulerHandle {
    sender: std::sync::mpsc::Sender<SchedulerCommand>,
    runtime: std::sync::Arc<std::sync::Mutex<SchedulerRuntime>>,
}
```

- `sync_rules_json` 先 `serde_json::from_str` 并逐条调用 Task 7B.1 校验；全部有效后才发送 `Replace`。
- `process_command(&mut SchedulerRuntime, SchedulerCommand)` 是线程内唯一 command 应用入口：Replace 只替换版本和规则，ClearError 只清空错误；两者都通过各自 channel 返回确认。
- `sync_rules` 和 `clear_runtime_error` 使用 `sync_channel(1)` 等待确认，`recv_timeout(Duration::from_secs(2))` 超时返回中文可诊断错误。
- `take_snapshot` 在同一把 mutex 内 clone 规则和错误，然后用 `std::mem::take` 原子取出两个诊断增量。
- 调度线程用 `recv_timeout(Duration::from_secs(1))` 唤醒；收到 command 时先应用 command 并确认，再用 `try_recv` 排空队列，最后执行一轮 `advance_runtime`。
- 发送闭包固定调用：

```rust
app.notification()
    .builder()
    .title(rule.title.clone())
    .body(rule.message.clone())
    .show()
    .map_err(|error| error.to_string())
```

不创建 shutdown command；进程退出时 sender 和线程自然结束。

- [ ] **Step 4: 注册 Tauri commands**

在 `lib.rs` 增加 `mod health_scheduler;`，在 notification plugin 注册之后、应用进入事件循环之前启动并 manage handle：

```rust
.setup(|app| {
    let scheduler = health_scheduler::start(app.handle().clone());
    app.manage(scheduler);
    Ok(())
})
```

commands 使用 managed state，不直接接触线程内部字段：

```rust
#[tauri::command]
fn sync_health_reminder_rules(
    scheduler: tauri::State<'_, health_scheduler::SchedulerHandle>,
    version: u64,
    rules_json: String,
) -> Result<(), String> {
    scheduler.sync_rules_json(version, &rules_json)
}
```

为 `take_health_reminder_runtime_snapshot` 和 `clear_health_reminder_runtime_error` 添加同样薄的 command，并加入 `generate_handler!`。

- [ ] **Step 5: 运行 Rust 测试与原生编译**

Run: `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml`

Expected: 全部 PASS。

Run: `cargo check --manifest-path apps/desktop/src-tauri/Cargo.toml`

Expected: Tauri setup、managed state、notification API 与 commands 编译通过。

- [ ] **Step 6: 提交原生线程**

```bash
git add apps/desktop/src-tauri/src/health_scheduler.rs apps/desktop/src-tauri/src/lib.rs
git commit -m "feat: run reminders outside the webview"
```

---

### Task 7B.3: PlatformBridge 原生调度协议

**Files:**
- Modify: `apps/desktop/src/app/platform.ts`
- Modify: `apps/desktop/src/app/platform.test.ts`
- Modify: `apps/desktop/src/app/App.test.tsx`
- Modify: `apps/desktop/src/plugins/health/HealthReminderPlugin.test.tsx`
- Modify: `apps/desktop/src/plugins/json/JsonToolsPlugin.test.tsx`
- Modify: `apps/desktop/src/plugins/qr/QrCodePlugin.test.tsx`
- Modify: `apps/desktop/src/workbench/WorkbenchPage.test.tsx`

**Interfaces:**
- Consumes: Task 7B.2 的三个 Tauri commands。
- Produces: spec 第 8.6 节的 `HealthReminderRuntimeSnapshot` 与三个 `PlatformBridge` 方法。

- [ ] **Step 1: 写 invoke 映射失败测试**

暂时保留 platform test 中 `sendNotification` mock 和两项直接发送测试，先加入新的原生调度协议测试：

```ts
import type { HealthReminderRule } from "@pwc/storage";

function intervalRule(): HealthReminderRule {
  return {
    id: "rule-1",
    pluginInstanceId: "health-reminder-main",
    enabled: true,
    mode: "interval",
    title: "站起来",
    message: "喝水走动",
    intervalMinutes: 1,
    fixedTime: null,
    lastTriggeredAt: null,
    nextTriggerAt: "2026-07-11T10:01:00.000Z",
    createdAt: "2026-07-11T10:00:00.000Z",
    updatedAt: "2026-07-11T10:00:00.000Z",
  };
}

it("同步完整健康提醒规则到原生调度器", async () => {
  invoke.mockResolvedValue(undefined);
  const rules = [intervalRule()];
  await createTauriPlatformBridge().syncHealthReminderRules(3, rules);
  expect(invoke).toHaveBeenCalledWith("sync_health_reminder_rules", {
    version: 3,
    rulesJson: JSON.stringify(rules),
  });
});

it("读取原生运行时快照", async () => {
  const snapshot = {
    version: 3,
    rules: [intervalRule()],
    notificationsSentDelta: 1,
    notificationFailuresDelta: 0,
    runtimeError: null,
  };
  invoke.mockResolvedValue(snapshot);
  await expect(createTauriPlatformBridge().takeHealthReminderRuntimeSnapshot())
    .resolves.toEqual(snapshot);
  expect(invoke).toHaveBeenCalledWith("take_health_reminder_runtime_snapshot");
});

it("清除原生运行时错误", async () => {
  invoke.mockResolvedValue(undefined);
  await createTauriPlatformBridge().clearHealthReminderRuntimeError();
  expect(invoke).toHaveBeenCalledWith("clear_health_reminder_runtime_error");
});
```

- [ ] **Step 2: 运行 platform test 并确认失败**

Run: `npm run test --workspace appsdesktop -- --run src/app/platform.test.ts`

Expected: FAIL，`PlatformBridge` 尚无三个原生调度方法。

- [ ] **Step 3: 修改 PlatformBridge**

增加原生调度类型与方法；为保证本任务提交后现有 Workbench 测试仍全绿，暂时保留 `sendNotification` import、`NotificationPayload` 和 `sendDesktopNotification`，统一在 Task 7B.4 替换页面调度测试后删除。增加：

```ts
import { decodeAppState, type AppState, type HealthReminderRule } from "@pwc/storage";

export type HealthReminderRuntimeSnapshot = {
  version: number;
  rules: HealthReminderRule[];
  notificationsSentDelta: number;
  notificationFailuresDelta: number;
  runtimeError: string | null;
};
```

真实 bridge 固定映射：

```ts
async syncHealthReminderRules(version, rules) {
  await invoke("sync_health_reminder_rules", { version, rulesJson: JSON.stringify(rules) });
},
async takeHealthReminderRuntimeSnapshot() {
  return invoke<HealthReminderRuntimeSnapshot>("take_health_reminder_runtime_snapshot");
},
async clearHealthReminderRuntimeError() {
  await invoke("clear_health_reminder_runtime_error");
},
```

更新所有测试 `bridge()` 工厂，在现有 `sendDesktopNotification` 默认值旁增加：

```ts
syncHealthReminderRules: vi.fn(async () => undefined),
takeHealthReminderRuntimeSnapshot: vi.fn(async () => ({
  version: 0,
  rules: [],
  notificationsSentDelta: 0,
  notificationFailuresDelta: 0,
  runtimeError: null,
})),
clearHealthReminderRuntimeError: vi.fn(async () => undefined),
```

- [ ] **Step 4: 运行平台与全前端测试**

Run: `npm run test --workspace appsdesktop -- --run src/app/platform.test.ts src/app/App.test.tsx src/plugins/health/HealthReminderPlugin.test.tsx src/plugins/json/JsonToolsPlugin.test.tsx src/plugins/qr/QrCodePlugin.test.tsx src/workbench/WorkbenchPage.test.tsx`

Expected: platform 新测试与全部现有前端测试 PASS；旧页面调度接口仍临时存在，但新的原生协议已经可调用。

- [ ] **Step 5: 提交平台协议**

```bash
git add apps/desktop/src/app apps/desktop/src/plugins/health/HealthReminderPlugin.test.tsx apps/desktop/src/plugins/json/JsonToolsPlugin.test.tsx apps/desktop/src/plugins/qr/QrCodePlugin.test.tsx apps/desktop/src/workbench/WorkbenchPage.test.tsx
git commit -m "refactor: expose native reminder scheduling"
```

---

### Task 7B.4: Workbench 规则同步与运行时恢复

**Files:**
- Modify: `apps/desktop/src/app/platform.ts`
- Modify: `apps/desktop/src/app/platform.test.ts`
- Modify: `apps/desktop/src/app/App.test.tsx`
- Modify: `apps/desktop/src/plugins/health/HealthReminderPlugin.test.tsx`
- Modify: `apps/desktop/src/plugins/json/JsonToolsPlugin.test.tsx`
- Modify: `apps/desktop/src/plugins/qr/QrCodePlugin.test.tsx`
- Modify: `apps/desktop/src/workbench/WorkbenchPage.tsx`
- Modify: `apps/desktop/src/workbench/WorkbenchPage.test.tsx`
- Modify: `apps/desktop/src-tauri/capabilities/default.json`

**Interfaces:**
- Consumes: Task 7B.3 的三个 `PlatformBridge` 方法。
- Produces: Rust 唯一到期所有者、5 秒快照/重试循环、规则版本防覆盖和恢复后持久化。

- [ ] **Step 1: 用原生快照测试替换旧页面发送测试**

删除 platform test 中 `sendNotification` mock 和两项直接发送测试，并删除 Workbench 中所有围绕 `sendDesktopNotification`、页面 30 秒 due check 和 `lastHealthCheckAtRef` 的测试。把测试文件类型导入改为 `import type { HealthReminderRuntimeSnapshot, PlatformBridge } from "../app/platform";`，再加入：

```tsx
it("启动时先跳过错过提醒再同步完整规则", async () => {
  vi.useFakeTimers();
  const syncHealthReminderRules = vi.fn(async () => undefined);
  const initialState = stateWithIntervalReminder({ nextTriggerAt: "2026-07-10T09:59:00.000Z" });
  vi.setSystemTime(new Date("2026-07-10T10:00:00.000Z"));
  render(<WorkbenchPage platform={bridge({
    loadAppState: vi.fn(async () => initialState),
    syncHealthReminderRules,
  })} />);
  await waitFor(() => expect(syncHealthReminderRules).toHaveBeenCalledTimes(1));
  const [version, rules] = syncHealthReminderRules.mock.calls[0];
  expect(version).toBe(1);
  expect(rules[0].nextTriggerAt).toBe("2026-07-10T10:01:00.000Z");
  vi.useRealTimers();
});

it("匹配版本快照只合并运行时字段和一次诊断增量", async () => {
  vi.useFakeTimers();
  const initialState = stateWithIntervalReminder();
  const runtimeRule = {
    ...initialState.healthReminderRules[0],
    lastTriggeredAt: "2026-07-10T10:45:00.000Z",
    nextTriggerAt: "2026-07-10T11:30:00.000Z",
  };
  const takeSnapshot = vi.fn()
    .mockResolvedValueOnce({
      version: 1,
      rules: [runtimeRule],
      notificationsSentDelta: 1,
      notificationFailuresDelta: 0,
      runtimeError: null,
    })
    .mockResolvedValue({
      version: 1,
      rules: [runtimeRule],
      notificationsSentDelta: 0,
      notificationFailuresDelta: 0,
      runtimeError: null,
    });
  const saveAppState = vi.fn(async () => undefined);
  render(<WorkbenchPage platform={bridge({
    loadAppState: vi.fn(async () => initialState),
    takeHealthReminderRuntimeSnapshot: takeSnapshot,
    saveAppState,
  })} />);
  await act(async () => vi.advanceTimersByTimeAsync(5_000));
  await waitFor(() => expect(saveAppState).toHaveBeenCalled());
  expect(getLatestSavedState(saveAppState).diagnostics.healthNotificationsSent).toBe(1);
  expect(getLatestSavedState(saveAppState).healthReminderRules[0]).toMatchObject({
    lastTriggeredAt: "2026-07-10T10:45:00.000Z",
    nextTriggerAt: "2026-07-10T11:30:00.000Z",
  });
  vi.useRealTimers();
});

it("旧版本快照不覆盖编辑后的规则并重新同步最新版本", async () => {
  const initialState = stateWithIntervalReminder();
  const syncHealthReminderRules = vi.fn(async () => undefined);
  const takeHealthReminderRuntimeSnapshot = vi.fn(async () => ({
    version: 1,
    rules: [{ ...initialState.healthReminderRules[0], title: "旧标题" }],
    notificationsSentDelta: 0,
    notificationFailuresDelta: 0,
    runtimeError: null,
  }));
  render(<WorkbenchPage platform={bridge({
    loadAppState: vi.fn(async () => initialState),
    syncHealthReminderRules,
    takeHealthReminderRuntimeSnapshot,
  })} />);

  await userEvent.click(await screen.findByRole("button", { name: "编辑 站起来" }));
  await userEvent.clear(screen.getByLabelText("提醒标题"));
  await userEvent.type(screen.getByLabelText("提醒标题"), "新标题");
  await userEvent.click(screen.getByRole("button", { name: "保存提醒" }));
  fireEvent(document, new Event("visibilitychange"));

  await waitFor(() => expect(syncHealthReminderRules).toHaveBeenCalledTimes(3));
  await waitFor(() => expect(syncHealthReminderRules).toHaveBeenLastCalledWith(
    2,
    expect.arrayContaining([expect.objectContaining({ title: "新标题" })]),
  ));
  expect(await screen.findByText("新标题")).toBeInTheDocument();
  expect(screen.queryByText("旧标题")).not.toBeInTheDocument();
});

it("调度同步失败时保留用户编辑并在五秒后重试最新规则", async () => {
  vi.useFakeTimers();
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const syncHealthReminderRules = vi.fn()
    .mockRejectedValueOnce(new Error("initial sync failed"))
    .mockRejectedValueOnce(new Error("edit sync failed"))
    .mockResolvedValue(undefined);
  const saveAppState = vi.fn(async () => undefined);
  const initialState = addOrRestorePlugin(
    createEmptyAppState("2026-07-11T09:00:00.000Z"),
    "health-reminder",
    "2026-07-11T09:00:00.000Z",
  );
  render(<WorkbenchPage platform={bridge({
    loadAppState: vi.fn(async () => initialState),
    syncHealthReminderRules,
    saveAppState,
  })} />);

  await user.click(await screen.findByRole("button", { name: "新增提醒" }));
  await user.type(screen.getByLabelText("提醒标题"), "喝水");
  await user.type(screen.getByLabelText("提醒文案"), "现在喝水");
  await user.clear(screen.getByLabelText("间隔分钟数"));
  await user.type(screen.getByLabelText("间隔分钟数"), "1");
  await user.click(screen.getByRole("button", { name: "保存提醒" }));

  await waitFor(() => expect(saveAppState).toHaveBeenCalled());
  expect(screen.getByText("喝水")).toBeInTheDocument();
  expect(screen.getByRole("alert")).toHaveTextContent("提醒调度同步失败");
  await act(async () => vi.advanceTimersByTimeAsync(5_000));
  await waitFor(() => expect(syncHealthReminderRules).toHaveBeenLastCalledWith(
    2,
    expect.arrayContaining([expect.objectContaining({ title: "喝水" })]),
  ));
  vi.useRealTimers();
});
```

继续加入以下恢复和错误测试：

```tsx
it("恢复可见时立即读取原生快照且不会并发读取", async () => {
  const pending = deferred<HealthReminderRuntimeSnapshot>();
  const takeSnapshot = vi.fn(() => pending.promise);
  render(<WorkbenchPage platform={bridge({ takeHealthReminderRuntimeSnapshot: takeSnapshot })} />);
  await waitFor(() => expect(takeSnapshot).not.toHaveBeenCalled());
  fireEvent(document, new Event("visibilitychange"));
  fireEvent(document, new Event("visibilitychange"));
  await waitFor(() => expect(takeSnapshot).toHaveBeenCalledTimes(1));
  pending.resolve({
    version: 1,
    rules: [],
    notificationsSentDelta: 0,
    notificationFailuresDelta: 0,
    runtimeError: null,
  });
});

it("原生快照读取失败时显示可见错误", async () => {
  const takeSnapshot = vi.fn(async () => { throw new Error("snapshot failed"); });
  render(<WorkbenchPage platform={bridge({ takeHealthReminderRuntimeSnapshot: takeSnapshot })} />);
  fireEvent(document, new Event("visibilitychange"));
  expect(await screen.findByRole("alert")).toHaveTextContent("无法读取提醒调度状态");
});

it("通知权限重新允许时同时清除原生运行时错误", async () => {
  const clearRuntimeError = vi.fn(async () => undefined);
  render(<WorkbenchPage platform={bridge({
    getNotificationPermissionStatus: vi.fn(async () => "prompt" as const),
    requestNotificationPermission: vi.fn(async () => "granted" as const),
    clearHealthReminderRuntimeError: clearRuntimeError,
  })} />);
  await userEvent.click(await screen.findByRole("button", { name: "开启通知" }));
  await waitFor(() => expect(clearRuntimeError).toHaveBeenCalledTimes(1));
});
```

- [ ] **Step 2: 运行 Workbench 测试并确认失败**

Run: `npm run test --workspace appsdesktop -- --run src/workbench/WorkbenchPage.test.tsx`

Expected: FAIL，当前仍使用页面发送循环且没有规则同步/快照恢复。

- [ ] **Step 3: 删除旧页面调度器**

从 `platform.ts` 删除 `sendNotification` import、`NotificationPayload` 和 `sendDesktopNotification`，并从所有测试 bridge 工厂删除该字段。

从 Workbench 删除：

- `calculateNextTriggerAt`、`isReminderDue` imports。
- `CHECK_INTERVAL_MS = 30_000`。
- `lastHealthCheckAtRef`。
- 现有包含 `sendDesktopNotification` 的完整 `useEffect`。

保留启动阶段 `rescheduleMissedRules`，它负责应用未运行或睡眠后尚未同步到文件的错过提醒重排。

同时把 capability 收紧为：

```json
"notification:allow-is-permission-granted",
"notification:allow-request-permission"
```

删除 `notification:allow-notify`；Rust 内部即时发送不经过前端 ACL。

- [ ] **Step 4: 实现版本同步与重试**

增加 refs：

```ts
const healthScheduleVersionRef = useRef(0);
const healthScheduleSyncedRef = useRef(false);
const healthRuntimePollRunningRef = useRef(false);
```

规则定义变化时同步递增版本，并始终读取最新 ref：

```ts
function syncHealthReminderRules(rules: AppState["healthReminderRules"], incrementVersion: boolean) {
  if (incrementVersion) healthScheduleVersionRef.current += 1;
  const version = healthScheduleVersionRef.current;
  healthScheduleSyncedRef.current = false;
  return platform.syncHealthReminderRules(version, rules)
    .then(() => {
      if (healthScheduleVersionRef.current === version) {
        healthScheduleSyncedRef.current = true;
        setHealthNotificationError(null);
      }
    })
    .catch((error) => {
      if (healthScheduleVersionRef.current === version) {
        setHealthNotificationError("提醒调度同步失败，请保持应用运行并重试");
      }
      throw error;
    });
}
```

初始 load 与 `handleHealthReminderRulesChange` 都同步完整规则，非规则状态保存不得调用。

- [ ] **Step 5: 实现快照合并与可见恢复**

建立单一 5 秒 effect：未同步时重试当前 `appStateRef.healthReminderRules`；已同步时调用 `takeHealthReminderRuntimeSnapshot`。快照版本匹配时只按 ID 合并 `lastTriggeredAt`、`nextTriggerAt`、`updatedAt`，诊断使用 delta 增加，运行时错误更新本地状态；版本不匹配时忽略 rule fields 并重新同步当前规则。

只有规则字段或诊断真正变化时才调用 `persistState`。`visibilitychange` 变为 `visible` 时调用同一个 guarded 函数，cleanup 时移除 listener 和 interval。

权限回调改为：

```tsx
onNotificationPermissionGranted={() => {
  setHealthNotificationError(null);
  void platform.clearHealthReminderRuntimeError().catch(() => undefined);
}}
```

- [ ] **Step 6: 运行 Workbench、Health 与全前端测试**

Run: `npm run test --workspace appsdesktop -- --run src/workbench/WorkbenchPage.test.tsx src/plugins/health/HealthReminderPlugin.test.tsx`

Expected: PASS，不再有任何 `sendDesktopNotification` 测试或调用。

Run: `npm test`

Expected: 全部 workspace 测试 PASS。

- [ ] **Step 7: 提交 Workbench 协调层**

```bash
git add apps/desktop/src/app apps/desktop/src/plugins/health/HealthReminderPlugin.test.tsx apps/desktop/src/plugins/json/JsonToolsPlugin.test.tsx apps/desktop/src/plugins/qr/QrCodePlugin.test.tsx apps/desktop/src/workbench apps/desktop/src-tauri/capabilities/default.json
git commit -m "feat: sync reminders with native runtime"
```

---

### Task 7B.5: 原生构建、生命周期验收与 review 更新

**Files:**
- Modify: `docs/changes/0004-workbench-experience-and-brand-refresh/superpowers/reviews/workbench-experience-and-brand-refresh-acceptance.md`
- Modify: `docs/changes/0004-workbench-experience-and-brand-refresh/README.md`
- Modify: `docs/README.md`
- Modify: `AGENTS.md`

**Interfaces:**
- Consumes: Tasks 7B.1–7B.4 的完整原生调度实现。
- Produces: 可审计的自动化、`.app` 生命周期和睡眠验收证据。

- [ ] **Step 1: 运行 fresh 自动化与构建**

```bash
npm test
npm run build --workspace appsdesktop
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml
cargo check --manifest-path apps/desktop/src-tauri/Cargo.toml
npm run tauri --workspace appsdesktop -- build
```

Expected: 全部 exit 0；记录测试文件数、测试数、Rust 测试数和 `花生桌面.app` 路径。

- [ ] **Step 2: 静态检查单一调度所有者和最小权限**

```bash
if rg -n 'sendDesktopNotification|sendNotification|lastHealthCheckAtRef|CHECK_INTERVAL_MS' apps/desktop/src; then exit 1; fi
node -e 'const c=require("./apps/desktop/src-tauri/capabilities/default.json"); const p=c.permissions; if(!p.includes("notification:allow-is-permission-granted")||!p.includes("notification:allow-request-permission")||p.includes("notification:allow-notify")) process.exit(1)'
test -d 'apps/desktop/src-tauri/target/release/bundle/macos/花生桌面.app'
```

Expected: exit 0；前端没有第二套到期发送路径。

- [ ] **Step 3: 验证前台、最小化和隐藏**

在同一条 1 分钟规则上依次执行：

1. 前台等待一次通知，记录系统时间、通知标题和规则下一次时间。
2. 最小化等待一次通知，确认 WebView 即使挂起仍通知。
3. 隐藏等待一次通知，确认仍通知。
4. 在两个状态切换边界前后观察同一计划时间，确认只出现一条通知。
5. 恢复窗口，确认插件的上次/下次时间和诊断与原生运行一致。

每一步保留系统通知截图或时间记录；任何一步失败都不得关闭 change。

- [ ] **Step 4: 验证规则变更、睡眠和退出**

1. 在临近到期前编辑标题或间隔，后续只按新规则通知。
2. 在临近到期前删除规则，旧版本结果不恢复规则且后续不通知。
3. 设置 1 分钟规则，让 Mac 睡眠超过 1 分钟；唤醒时不补发，下一次时间位于未来，之后正常周期通知一次。
4. 设置 1 分钟规则后完全退出应用，等待超过 1 分钟，不出现通知；重启后不补发退出期间提醒。
5. 在 macOS“系统设置 → 通知”中关闭花生桌面通知后等待一次到期，确认规则仍推进下一次时间；恢复窗口后检查权限指引。随后重新开启通知并等待下一周期，确认通知恢复且旧错误清除。

- [ ] **Step 5: 更新验收记录并决定是否收口**

把每项真实结果、命令、exit code、测试数量和剩余风险写入现有 review。只有 Step 1–4 全部通过时：

- Change README 改为“已实现，验收结果见 review”。
- `docs/README.md` 把 0004 标记为已收口的当前增量需求。
- `AGENTS.md` 把 spec 和 review 路由标记为已实施。

任何真实项失败时继续保持“实现中”，并写清失败状态和复现证据。

- [ ] **Step 6: 提交原生验收记录**

```bash
git add docs/changes/0004-workbench-experience-and-brand-refresh/superpowers/reviews/workbench-experience-and-brand-refresh-acceptance.md docs/changes/0004-workbench-experience-and-brand-refresh/README.md docs/README.md AGENTS.md
git commit -m "docs: verify native reminder scheduling"
```

---

### Task 8: 花生桌面品牌、窗口与正式图标

**Files:**
- Modify: `apps/desktop/index.html`
- Modify: `apps/desktop/src/workbench/WorkbenchPage.tsx`
- Modify: `apps/desktop/src/workbench/WorkbenchPage.test.tsx`
- Modify: `apps/desktop/src/plugins/health/HealthReminderPlugin.tsx`
- Modify: `apps/desktop/src/plugins/health/HealthReminderPlugin.test.tsx`
- Modify: `apps/desktop/src-tauri/tauri.conf.json`
- Modify: `apps/desktop/src-tauri/icons/*`
- Reference: `docs/changes/0004-workbench-experience-and-brand-refresh/assets/peanut-logo-concept.png`

**Interfaces:**
- Preserves: Tauri identifier `com.personalworkconsole.desktop`。
- Produces: `花生桌面.app`、`1500×1000` 默认窗口和正式图标集。

- [ ] **Step 1: 写可见品牌失败测试**

在 `WorkbenchPage.test.tsx` 增加：

```tsx
it("使用花生桌面作为可见品牌", async () => {
  render(<WorkbenchPage platform={bridge()} />);
  expect(screen.getByRole("heading", { name: "花生桌面" })).toBeInTheDocument();
  expect(screen.queryByText("Personal Work Console")).not.toBeInTheDocument();
});
```

把健康提醒系统设置指引断言改为“允许花生桌面发送通知”。

- [ ] **Step 2: 运行品牌相关测试并确认失败**

Run: `npm run test --workspace appsdesktop -- --run src/workbench/WorkbenchPage.test.tsx src/plugins/health/HealthReminderPlugin.test.tsx`

Expected: FAIL；界面仍显示英文名。

- [ ] **Step 3: 修改可见文案和 Tauri 配置**

`tauri.conf.json` 必须得到：

```json
{
  "productName": "花生桌面",
  "identifier": "com.personalworkconsole.desktop",
  "app": {
    "windows": [{
      "title": "花生桌面",
      "width": 1500,
      "height": 1000
    }]
  }
}
```

保留其他现有字段。把 `apps/desktop/index.html` 的 `<title>`、Workbench 标题和权限指引同步改为“花生桌面”；不修改 Cargo crate 名、bundle identifier 或数据目录。

- [ ] **Step 4: 从已批准概念稿生成图标集**

Run: `npm run tauri --workspace appsdesktop -- icon ../../docs/changes/0004-workbench-experience-and-brand-refresh/assets/peanut-logo-concept.png`

Expected: 更新 `apps/desktop/src-tauri/icons/` 下的 PNG、ICNS 和 ICO；命令 exit 0。

使用图片查看工具检查 16、32、128 和 256 px：花生主体清晰、皇冠不脱离、没有水印或签名。如果自动缩放保留过多空白，只调整源图裁切后重新运行同一命令，不手工逐个编辑派生尺寸。

- [ ] **Step 5: 运行测试与配置检查**

Run: `npm run test --workspace appsdesktop -- --run src/workbench/WorkbenchPage.test.tsx src/plugins/health/HealthReminderPlugin.test.tsx`

Expected: PASS。

Run:

```bash
node -e 'const c=require("./apps/desktop/src-tauri/tauri.conf.json"); const w=c.app.windows[0]; if(c.productName!=="花生桌面"||c.identifier!=="com.personalworkconsole.desktop"||w.title!=="花生桌面"||w.width!==1500||w.height!==1000||"minWidth" in w||"minHeight" in w) process.exit(1)'
if rg -n 'Personal Work Console' apps/desktop/index.html apps/desktop/src/workbench/WorkbenchPage.tsx apps/desktop/src/plugins/health/HealthReminderPlugin.tsx apps/desktop/src-tauri/tauri.conf.json; then exit 1; fi
```

Expected: exit 0，无输出。

- [ ] **Step 6: 构建并检查应用产物**

Run: `npm run tauri --workspace appsdesktop -- build`

Expected: `apps/desktop/src-tauri/target/release/bundle/macos/花生桌面.app` 存在并可启动。

- [ ] **Step 7: 提交品牌资源**

```bash
git add apps/desktop/index.html apps/desktop/src/workbench/WorkbenchPage.tsx apps/desktop/src/workbench/WorkbenchPage.test.tsx apps/desktop/src/plugins/health/HealthReminderPlugin.tsx apps/desktop/src/plugins/health/HealthReminderPlugin.test.tsx apps/desktop/src-tauri/tauri.conf.json apps/desktop/src-tauri/icons
git commit -m "feat: rename app to 花生桌面"
```

---

### Task 9: 全量验证、对抗性审查与 Change 收口

**Files:**
- Modify: `docs/changes/0004-workbench-experience-and-brand-refresh/superpowers/reviews/workbench-experience-and-brand-refresh-acceptance.md`
- Modify: `docs/changes/0004-workbench-experience-and-brand-refresh/README.md`
- Modify: `docs/README.md`
- Modify: `AGENTS.md`

**Interfaces:**
- Consumes: Tasks 1–8 的全部实现与提交。
- Produces: 可审计的自动化、构建、原生验收和剩余风险记录。

- [ ] **Step 1: 运行完整 JavaScript/TypeScript 测试**

Run: `npm test`

Expected: 所有 workspace 测试 PASS，exit 0。记录测试文件数和测试数。

- [ ] **Step 2: 运行前端构建**

Run: `npm run build`

Expected: TypeScript 与 Vite build PASS，exit 0。

- [ ] **Step 3: 运行 Rust 测试**

Run: `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml`

Expected: 全部 Rust 测试 PASS，exit 0。

- [ ] **Step 4: 运行 Tauri `.app` 构建**

Run: `npm run tauri --workspace appsdesktop -- build`

Expected: `apps/desktop/src-tauri/target/release/bundle/macos/花生桌面.app` 生成，exit 0。

- [ ] **Step 5: 执行对抗性状态迁移与交互检查**

逐项验证并记录：

- 用 Change 0003 状态文件启动，既有卡片全部锁定且位置尺寸不变。
- 添加新插件，新卡片解锁。
- 移动、缩放、锁定、退出、重启，状态保持。
- 移除并恢复插件，恢复原布局状态。
- 文字框选、按钮点击、文件选择不移动卡片。
- JSON 复制失败保留输出。
- 二维码无图片粘贴保持界面不变。
- 原 bundle identifier 对应的数据文件仍被读取。

Expected: 全部符合 spec；任何一项失败都回到对应任务修复并重跑相关自动化。

- [ ] **Step 6: 执行真实剪贴板与通知验收**

在 fresh 构建的 `花生桌面.app` 中重新执行：JSON 格式化自动复制、JSON 压缩自动复制、二维码图片 `Command+V`、通知首次授权、前台/最小化/隐藏/退出四状态、状态切换不重复、睡眠超过一个周期不补发，以及临近到期编辑/删除只采用最新规则。

Expected: 全部符合 Task 7B.5 和 spec 第 14 节；无法执行的项目必须保持 change 未完成。Task 7B.5 的定向证据可以引用，但本步骤仍需确认最终构建包含同一提交且没有后续回归。

- [ ] **Step 7: 写验收 review**

创建 `workbench-experience-and-brand-refresh-acceptance.md`，按以下固定结构记录 Step 1–6 的真实结果：

```markdown
# Change 0004 验收记录

## 自动化与构建

## 数据迁移与工作台交互

## 三个插件

## 品牌与原生能力

## 对抗性审查

## 剩余风险
```

每个小节必须写入实际命令、exit code、测试数量或人工步骤结果；不得写“已验证”而不附证据。

- [ ] **Step 8: 只在全部必需验收通过后收口文档**

把当前 change README 状态改为“已实现，验收结果见 review”，在 `docs/README.md` 更新 Change 0004 索引和当前需求参考链路，在 `AGENTS.md` 把 Change 0004 spec 标记为已批准且已实施。若任何真实 `.app` 必需验收未通过，状态改为“实现中”并在 review 记录阻塞证据，不得使用完成措辞。

- [ ] **Step 9: 提交验收与收口文档**

```bash
git add docs/changes/0004-workbench-experience-and-brand-refresh/superpowers/reviews/workbench-experience-and-brand-refresh-acceptance.md docs/changes/0004-workbench-experience-and-brand-refresh/README.md docs/README.md AGENTS.md
git commit -m "docs: record 0004 acceptance"
```

---

### Task 10: 2026-07-12 验收修复

**Files:**
- Modify: `apps/desktop/src/app/platform.ts`
- Modify: `apps/desktop/src/app/platform.test.ts`
- Modify: `apps/desktop/src/plugins/qr/QrCodePlugin.tsx`
- Modify: `apps/desktop/src/plugins/qr/QrCodePlugin.test.tsx`
- Modify: `apps/desktop/src-tauri/capabilities/default.json`
- Modify: `apps/desktop/src-tauri/src/health_scheduler.rs`
- Modify: `apps/desktop/src-tauri/src/lib.rs`
- Modify: `apps/desktop/src/workbench/WorkbenchPage.tsx`
- Modify: `apps/desktop/src/workbench/WorkbenchPage.test.tsx`
- Modify: `apps/desktop/src/workbench/PluginDrawer.tsx`
- Create/Modify: `apps/desktop/src/workbench/PluginDrawer.test.tsx`（如不存在则创建）
- Modify: `apps/desktop/src/app/app.css`
- Modify: `apps/desktop/src-tauri/tauri.conf.json`
- Modify: `apps/desktop/package.json`
- Modify: `docs/changes/0004-workbench-experience-and-brand-refresh/superpowers/reviews/workbench-experience-and-brand-refresh-acceptance.md`

**Interfaces:**
- Consumes: Task 7B 已完成的 `syncHealthReminderRules`、`takeHealthReminderRuntimeSnapshot` 和原生调度线程。
- Produces: `ClipboardImageData`、`PlatformBridge.readClipboardImage()`、`HealthReminderForegroundAlert`、`PlatformBridge.syncHealthReminderWindowState(foregroundVisible)`。
- Produces: 插件库两态 UI、明显打开锁图标、前台应用内健康提醒、二维码真实系统剪贴板图片粘贴。

- [ ] **Step 1: 为平台桥接写失败测试**

在 `apps/desktop/src/app/platform.test.ts` 增加：

```ts
it("读取系统剪贴板图片时返回 RGBA 与尺寸", async () => {
  const rgba = new Uint8Array([1, 2, 3, 4]);
  readImage.mockResolvedValue({
    rgba: vi.fn(async () => rgba),
    size: vi.fn(async () => ({ width: 1, height: 1 })),
  });

  await expect(createTauriPlatformBridge().readClipboardImage()).resolves.toEqual({
    rgba,
    width: 1,
    height: 1,
  });
});

it("系统剪贴板没有图片时返回 null", async () => {
  readImage.mockRejectedValue(new Error("no image"));

  await expect(createTauriPlatformBridge().readClipboardImage()).resolves.toBeNull();
});

it("同步前台可见状态到原生调度器", async () => {
  invoke.mockResolvedValue(undefined);

  await createTauriPlatformBridge().syncHealthReminderWindowState(true);

  expect(invoke).toHaveBeenCalledWith("sync_health_reminder_window_state", {
    foregroundVisible: true,
  });
});
```

Mock `@tauri-apps/plugin-clipboard-manager` 时补 `readImage`。`HealthReminderRuntimeSnapshot` 测试夹具增加 `foregroundAlerts: []`。

Run: `npm run test --workspace appsdesktop -- --run src/app/platform.test.ts`

Expected: FAIL，缺少 `readClipboardImage`、`readImage` mock 或 `syncHealthReminderWindowState`。

- [ ] **Step 2: 实现平台桥接和 capability**

在 `apps/desktop/src/app/platform.ts` 增加：

```ts
import { readImage, writeText } from "@tauri-apps/plugin-clipboard-manager";

export type ClipboardImageData = {
  rgba: Uint8Array;
  width: number;
  height: number;
};

export type HealthReminderForegroundAlert = {
  ruleId: string;
  title: string;
  message: string;
  triggeredAt: string;
};
```

`HealthReminderRuntimeSnapshot` 增加：

```ts
foregroundAlerts: HealthReminderForegroundAlert[];
```

`PlatformBridge` 增加：

```ts
readClipboardImage(): Promise<ClipboardImageData | null>;
syncHealthReminderWindowState(foregroundVisible: boolean): Promise<void>;
```

`createTauriPlatformBridge` 实现：

```ts
async readClipboardImage() {
  try {
    const image = await readImage();
    const [rgba, size] = await Promise.all([image.rgba(), image.size()]);
    return { rgba, width: size.width, height: size.height };
  } catch {
    return null;
  }
},
async syncHealthReminderWindowState(foregroundVisible) {
  await invoke("sync_health_reminder_window_state", { foregroundVisible });
},
```

在 `apps/desktop/src-tauri/capabilities/default.json` 增加：

```json
"clipboard-manager:allow-read-image"
```

Run: `npm run test --workspace appsdesktop -- --run src/app/platform.test.ts`

Expected: PASS。

Commit:

```bash
git add apps/desktop/src/app/platform.ts apps/desktop/src/app/platform.test.ts apps/desktop/src-tauri/capabilities/default.json apps/desktop/src/workbench/WorkbenchPage.test.tsx apps/desktop/src/plugins/health/HealthReminderPlugin.test.tsx apps/desktop/src/plugins/json/JsonToolsPlugin.test.tsx apps/desktop/src/plugins/qr/QrCodePlugin.test.tsx
git commit -m "feat: expose clipboard image and foreground state bridge"
```

- [ ] **Step 3: 为二维码系统剪贴板粘贴写失败测试**

在 `apps/desktop/src/plugins/qr/QrCodePlugin.test.tsx` 增加：

```ts
it("浏览器 paste 没有图片时读取系统剪贴板图片并解码", async () => {
  decodeQrFromImageDataMock.mockReturnValue({ ok: true, text: "clipboard-result" });
  const readClipboardImage = vi.fn(async () => ({
    rgba: new Uint8Array(120 * 120 * 4),
    width: 120,
    height: 120,
  }));
  render(<QrCodePlugin platform={bridge({ readClipboardImage })} />);

  await userEvent.click(screen.getByRole("button", { name: "解码" }));
  fireEvent.paste(screen.getByTestId("qr-plugin"), {
    clipboardData: { items: [] },
  });

  expect(await screen.findByText("剪贴板图片")).toBeInTheDocument();
  expect(await screen.findByDisplayValue("clipboard-result")).toBeInTheDocument();
  expect(readClipboardImage).toHaveBeenCalledTimes(1);
});

it("系统剪贴板也没有图片时保持当前解码结果不变", async () => {
  decodeQrFromImageDataMock.mockReturnValue({ ok: true, text: "old-result" });
  const readClipboardImage = vi.fn(async () => null);
  render(<QrCodePlugin platform={bridge({ readClipboardImage })} />);

  await userEvent.click(screen.getByRole("button", { name: "解码" }));
  await userEvent.upload(
    screen.getByLabelText("选择二维码图片"),
    new File(["image"], "code.png", { type: "image/png" }),
  );
  expect(await screen.findByDisplayValue("old-result")).toBeInTheDocument();

  fireEvent.paste(screen.getByTestId("qr-plugin"), {
    clipboardData: { items: [] },
  });

  expect(screen.getByDisplayValue("old-result")).toBeInTheDocument();
  expect(screen.getByText("code.png")).toBeInTheDocument();
});
```

Run: `npm run test --workspace appsdesktop -- --run src/plugins/qr/QrCodePlugin.test.tsx`

Expected: FAIL，组件尚未调用系统剪贴板兜底。

- [ ] **Step 4: 实现二维码剪贴板兜底**

在 `QrCodePlugin.tsx` 抽出统一图片处理：

```ts
function createPreviewFromImageData(imageData: ImageData): string {
  const canvas = document.createElement("canvas");
  canvas.width = imageData.width;
  canvas.height = imageData.height;
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("图片无法读取");
  }
  context.putImageData(imageData, 0, 0);
  return canvas.toDataURL("image/png");
}

function processDecodedImage(imageData: ImageData, imageUrl: string, sourceName: string) {
  const currentSequence = decodeSequenceRef.current + 1;
  decodeSequenceRef.current = currentSequence;
  setDecodePending(true);
  setDecodedPreview(null);
  setDecodeResult(null);
  setDecodeError(null);

  queueMicrotask(() => {
    if (decodeSequenceRef.current !== currentSequence) return;
    setDecodedPreview({ fileName: sourceName, imageUrl });
    const result = decodeQrFromImageData(imageData);
    if (result.ok) {
      setDecodeResult(result);
      setDecodeError(null);
      onDecodeSuccess?.();
    } else {
      setDecodeResult(null);
      setDecodeError(result.error);
    }
    setDecodePending(false);
  });
}
```

让文件读取路径在 `readImageData(file)` 后调用 `processDecodedImage(imageData, imageUrl, displayName)`。

新增兜底：

```ts
async function processClipboardImageFallback() {
  const clipboardImage = await platform.readClipboardImage();
  if (!clipboardImage) {
    return;
  }

  const imageData = new ImageData(
    new Uint8ClampedArray(clipboardImage.rgba),
    clipboardImage.width,
    clipboardImage.height,
  );
  processDecodedImage(imageData, createPreviewFromImageData(imageData), "剪贴板图片");
}
```

`handlePaste` 中如果浏览器事件没有图片且 `mode === "decode"`，调用 `processClipboardImageFallback()`；无图片时不 `preventDefault`。

Run:

```bash
npm run test --workspace appsdesktop -- --run src/plugins/qr/QrCodePlugin.test.tsx
```

Expected: PASS。

Commit:

```bash
git add apps/desktop/src/plugins/qr/QrCodePlugin.tsx apps/desktop/src/plugins/qr/QrCodePlugin.test.tsx
git commit -m "fix: decode QR images from system clipboard"
```

- [ ] **Step 5: 为原生前台提醒分流写失败测试**

在 `apps/desktop/src-tauri/src/health_scheduler.rs` 增加 Rust 测试：

```rust
#[test]
fn foreground_due_rule_records_alert_without_system_notification() {
    let now = parse("2026-07-11T10:00:00Z");
    let mut runtime = runtime_with(interval_rule("2026-07-11T09:59:59Z"));
    runtime.foreground_visible = true;
    let mut send_count = 0;

    advance_runtime(&mut runtime, parse("2026-07-11T09:59:59Z"), now, |_| {
        send_count += 1;
        Ok(())
    });

    assert_eq!(send_count, 0);
    assert_eq!(runtime.notifications_sent_delta, 1);
    assert_eq!(runtime.foreground_alerts.len(), 1);
    assert_eq!(runtime.foreground_alerts[0].title, "站起来");
}

#[test]
fn background_due_rule_uses_system_notification_without_foreground_alert() {
    let now = parse("2026-07-11T10:00:00Z");
    let mut runtime = runtime_with(interval_rule("2026-07-11T09:59:59Z"));
    runtime.foreground_visible = false;
    let mut send_count = 0;

    advance_runtime(&mut runtime, parse("2026-07-11T09:59:59Z"), now, |_| {
        send_count += 1;
        Ok(())
    });

    assert_eq!(send_count, 1);
    assert_eq!(runtime.foreground_alerts.len(), 0);
}
```

Run: `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml foreground_due_rule`

Expected: FAIL，运行时尚无 `foreground_visible` 和 `foreground_alerts`。

- [ ] **Step 6: 实现原生前台提醒分流和命令**

在 `health_scheduler.rs` 增加：

```rust
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct HealthReminderForegroundAlert {
    pub rule_id: String,
    pub title: String,
    pub message: String,
    pub triggered_at: String,
}
```

`SchedulerRuntime` 增加：

```rust
pub foreground_visible: bool,
pub foreground_alerts: Vec<HealthReminderForegroundAlert>,
```

`HealthReminderRuntimeSnapshot` 增加：

```rust
pub foreground_alerts: Vec<HealthReminderForegroundAlert>,
```

`SchedulerCommand` 增加：

```rust
SetForegroundVisible {
    foreground_visible: bool,
    acknowledged: mpsc::SyncSender<Result<(), String>>,
},
```

`take_snapshot` 使用 `std::mem::take(&mut runtime.foreground_alerts)`。

`advance_runtime` 中 due rule 计算下一次后：

```rust
if runtime.foreground_visible {
    runtime.notifications_sent_delta += 1;
    runtime.runtime_error = None;
    runtime.foreground_alerts.push(HealthReminderForegroundAlert {
        rule_id: rule.id.clone(),
        title: rule.title.clone(),
        message: rule.message.clone(),
        triggered_at: now_iso.clone(),
    });
    rule.last_triggered_at = Some(now_iso.clone());
    continue;
}
```

在 `lib.rs` 增加 Tauri command：

```rust
#[tauri::command]
fn sync_health_reminder_window_state(
    scheduler: tauri::State<'_, health_scheduler::SchedulerHandle>,
    foreground_visible: bool,
) -> Result<(), String> {
    scheduler.sync_foreground_visible(foreground_visible)
}
```

Run:

```bash
cargo fmt --manifest-path apps/desktop/src-tauri/Cargo.toml
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml foreground_due_rule
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml
```

Expected: PASS。

Commit:

```bash
git add apps/desktop/src-tauri/src/health_scheduler.rs apps/desktop/src-tauri/src/lib.rs
git commit -m "feat: route foreground reminders to in-app alerts"
```

- [ ] **Step 7: 为工作台 UI 验收修复写失败测试**

在 `WorkbenchPage.test.tsx` 覆盖：

```ts
it("不再展示顶部副文案和健康卡片标题栏下一条提醒", async () => {
  render(<WorkbenchPage platform={bridge({ loadAppState: vi.fn(async () => stateWithIntervalReminder()) })} />);

  expect(await screen.findByRole("heading", { name: "花生桌面" })).toBeInTheDocument();
  expect(screen.queryByText("本地工作台 · macOS")).not.toBeInTheDocument();
  expect(screen.queryByText(/下一次 .* · 站起来/)).not.toBeInTheDocument();
});

it("原生前台提醒事件显示应用内提醒", async () => {
  const initialState = stateWithIntervalReminder();
  const takeHealthReminderRuntimeSnapshot = vi.fn(async () => ({
    version: 1,
    rules: initialState.healthReminderRules,
    notificationsSentDelta: 1,
    notificationFailuresDelta: 0,
    foregroundAlerts: [{
      ruleId: "rule-1",
      title: "站起来",
      message: "喝水走动",
      triggeredAt: "2026-07-11T10:00:00.000Z",
    }],
    runtimeError: null,
  }));

  render(<WorkbenchPage platform={bridge({ loadAppState: vi.fn(async () => initialState), takeHealthReminderRuntimeSnapshot })} />);
  fireEvent(document, new Event("visibilitychange"));

  expect(await screen.findByRole("status")).toHaveTextContent("站起来");
  expect(screen.getByRole("status")).toHaveTextContent("喝水走动");
});
```

在 `PluginDrawer.test.tsx` 覆盖：

```ts
it("隐藏插件在可添加中显示添加，不暴露恢复状态", () => {
  render(<PluginDrawer open onAdd={onAdd} onRestore={onRestore} onClose={onClose} statuses={{
    "health-reminder": "hidden",
    "json-tools": "visible",
    "qr-code-generator": "not-added",
  }} />);

  expect(screen.queryByText("已隐藏")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /恢复/ })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "添加 健康提醒" })).toBeInTheDocument();
});
```

Run:

```bash
npm run test --workspace appsdesktop -- --run src/workbench/WorkbenchPage.test.tsx src/workbench/PluginDrawer.test.tsx
```

Expected: FAIL。

- [ ] **Step 8: 实现工作台 UI 清理、前台提醒 Toast 和插件库两态**

在 `WorkbenchPage.tsx`：

- 删除顶部副文案 `<p>本地工作台 · macOS</p>`。
- `createHealthPluginSummary` 的标题栏摘要不再返回下一条提醒；健康卡片标题栏副文案渲染为空或静态非重复文本。
- import 中用本地 `UnlockedIcon` 替代 `Unlock`。
- 增加前台提醒状态：

```ts
const [healthForegroundAlert, setHealthForegroundAlert] = useState<HealthReminderForegroundAlert | null>(null);
const healthForegroundAlertTimerRef = useRef<number | null>(null);
```

- `applyHealthRuntimeSnapshot` 处理 `snapshot.foregroundAlerts` 最新一条，显示应用内提醒并自动清除。
- `useEffect` 监听 `visibilitychange`、`focus`、`blur`，调用 `platform.syncHealthReminderWindowState(document.visibilityState === "visible" && document.hasFocus())`。
- 将前台可见时的 runtime poll 间隔改为 1 秒，或统一把 `HEALTH_RUNTIME_POLL_MS` 改为 `1_000`。

在 `PluginDrawer.tsx`：

- 删除 `hidden` section。
- `available` 包含 `not-added` 与 `hidden`。
- row action 根据 status 调 `onAdd` 或 `onRestore`，按钮文案都为“添加”。

在 `app.css`：

- 为应用内健康提醒 Toast 添加样式。
- 去掉健康提醒新增区附近重复 border。

Run:

```bash
npm run test --workspace appsdesktop -- --run src/workbench/WorkbenchPage.test.tsx src/workbench/PluginDrawer.test.tsx
npm run build --workspace appsdesktop
```

Expected: PASS。

Commit:

```bash
git add apps/desktop/src/workbench/WorkbenchPage.tsx apps/desktop/src/workbench/WorkbenchPage.test.tsx apps/desktop/src/workbench/PluginDrawer.tsx apps/desktop/src/workbench/PluginDrawer.test.tsx apps/desktop/src/app/app.css
git commit -m "fix: simplify workbench acceptance UI"
```

- [ ] **Step 9: 更新版本并验证通知图标安装路径**

修改：

```json
// apps/desktop/src-tauri/tauri.conf.json
"version": "0.1.1"
```

如果 `apps/desktop/package.json` 有 `"version": "0.1.0"`，同步为 `"0.1.1"`。

Run:

```bash
npm test
npm run build --workspace appsdesktop
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml
cargo check --manifest-path apps/desktop/src-tauri/Cargo.toml
npm run tauri --workspace appsdesktop -- build
```

Expected: 全部 exit 0，`花生桌面.app` 生成。

安装到本地：

```bash
osascript -e 'tell application "花生桌面" to quit' 2>/dev/null || true
ditto apps/desktop/src-tauri/target/release/bundle/macos/花生桌面.app /Applications/花生桌面.app
xattr -dr com.apple.quarantine /Applications/花生桌面.app 2>/dev/null || true
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f /Applications/花生桌面.app
touch /Applications/花生桌面.app
/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' /Applications/花生桌面.app/Contents/Info.plist
/usr/libexec/PlistBuddy -c 'Print :CFBundleIconFile' /Applications/花生桌面.app/Contents/Info.plist
```

Expected: version 为 `0.1.1`，icon file 为 `icon.icns`。

Commit:

```bash
git add apps/desktop/src-tauri/tauri.conf.json apps/desktop/package.json
git commit -m "chore: refresh installed app metadata"
```

- [ ] **Step 10: 更新验收记录**

在 `workbench-experience-and-brand-refresh-acceptance.md` 追加：

- 2026-07-12 验收问题列表。
- 自动化命令、exit code、测试数量。
- 本地安装路径 `/Applications/花生桌面.app`。
- 待用户确认项：二维码真实系统剪贴板图片、前台聚焦应用内提醒、通知图标是否已刷新。

Commit:

```bash
git add docs/changes/0004-workbench-experience-and-brand-refresh/superpowers/reviews/workbench-experience-and-brand-refresh-acceptance.md
git commit -m "docs: record 0004 acceptance fixes"
```

---

### Task 11: 第二轮真实验收修复

**Files:**
- Modify: `apps/desktop/src/plugins/qr/QrCodePlugin.tsx`
- Modify: `apps/desktop/src/plugins/qr/QrCodePlugin.test.tsx`
- Modify: `apps/desktop/src/workbench/WorkbenchPage.tsx`
- Modify: `apps/desktop/src/workbench/WorkbenchPage.test.tsx`
- Modify: `apps/desktop/src/app/app.css`
- Create: `apps/desktop/src-tauri/Info.plist`
- Modify: `apps/desktop/src-tauri/tauri.conf.json`
- Modify: `apps/desktop/package.json`
- Modify: `package-lock.json`
- Modify: `docs/changes/0004-workbench-experience-and-brand-refresh/superpowers/reviews/workbench-experience-and-brand-refresh-acceptance.md`

**Interfaces:**
- Consumes: `PlatformBridge.readClipboardImage(): Promise<ClipboardImageData | null>`。
- Produces: 系统剪贴板优先、浏览器 PNG/JPEG 文件兜底的粘贴顺序。
- Produces: `CFBundleIconFile=peanut-desktop-v2.icns`，同时保持 `CFBundleIdentifier=com.personalworkconsole.desktop`。

- [ ] **Step 1: 写二维码第二轮失败测试并确认 RED**

在 `QrCodePlugin.test.tsx` 增加：

```ts
it("macOS TIFF paste 优先读取系统剪贴板图片", async () => {
  const readClipboardImage = vi.fn(async () => ({
    rgba: new Uint8Array(120 * 120 * 4),
    width: 120,
    height: 120,
  }));
  decodeQrFromImageDataMock.mockReturnValue({ ok: true, text: "native-result" });
  render(<QrCodePlugin platform={bridge({ readClipboardImage })} />);
  await userEvent.click(screen.getByRole("button", { name: "解码" }));

  fireEvent.paste(screen.getByTestId("qr-plugin"), {
    clipboardData: {
      items: [{
        kind: "file",
        type: "image/tiff",
        getAsFile: () => new File(["tiff"], "clipboard.tiff", { type: "image/tiff" }),
      }],
    },
  });

  expect(await screen.findByDisplayValue("native-result")).toBeInTheDocument();
  expect(screen.queryByText("请选择 PNG 或 JPEG 图片。")).not.toBeInTheDocument();
});

it("解码入口不承诺拖入且上传区域可聚焦", async () => {
  render(<QrCodePlugin platform={bridge()} />);
  await userEvent.click(screen.getByRole("button", { name: "解码" }));
  expect(screen.getByText("粘贴或选择 PNG/JPEG 图片")).toBeInTheDocument();
  expect(screen.queryByText(/拖入/)).not.toBeInTheDocument();
  expect(screen.getByLabelText("二维码图片粘贴区域")).toHaveAttribute("tabindex", "0");
});
```

Run:

```bash
node node_modules/vitest/vitest.mjs run --root apps/desktop src/plugins/qr/QrCodePlugin.test.tsx
```

Expected: FAIL；TIFF 路径显示文件类型错误，上传区缺少焦点语义，旧文案仍包含“拖入”。

- [ ] **Step 2: 实现最小二维码修复并确认 GREEN**

在 `QrCodePlugin.tsx`：

- 把 `processClipboardImageFallback` 改为返回 `Promise<boolean>`，成功处理图片返回 `true`，无图片返回 `false`。
- `handlePaste` 先 await 系统剪贴板；返回 `false` 后只接受浏览器 PNG/JPEG 文件项。
- 上传容器增加 `aria-label="二维码图片粘贴区域"`、`tabIndex={0}`，使点击非交互区域后焦点留在插件内。
- 插件根元素增加 `onKeyDown`：解码模式收到 `metaKey + v` 时同步 `preventDefault()` 并调用 `processClipboardImageFallback()`，使真实 `Command+V` 不依赖 WebView 是否派发 `paste`。
- 文案改为“粘贴或选择 PNG/JPEG 图片”。

Run:

```bash
node node_modules/vitest/vitest.mjs run --root apps/desktop src/plugins/qr/QrCodePlugin.test.tsx
```

Expected: PASS。

Commit:

```bash
git add apps/desktop/src/plugins/qr/QrCodePlugin.tsx apps/desktop/src/plugins/qr/QrCodePlugin.test.tsx
git commit -m "fix: read macOS QR images from system clipboard"
```

- [ ] **Step 3: 写前台提醒失败测试并确认 RED**

扩展 `WorkbenchPage.test.tsx` 的前台提醒用例：

```ts
const status = await screen.findByRole("status");
expect(status).toHaveTextContent("健康提醒");
expect(status).toHaveTextContent("2");
expect(status).toHaveClass("health-foreground-toast");
```

增加 CSS 文本检查，要求 `.health-foreground-toast` 含 `width: clamp(280px, 28vw, 360px)` 与窗口最大宽度。

Run:

```bash
node node_modules/vitest/vitest.mjs run --root apps/desktop src/workbench/WorkbenchPage.test.tsx
```

Expected: FAIL；当前 Toast 没有“健康提醒”上下文和宽度约束。

- [ ] **Step 4: 实现稳定宽度 Toast 并确认 GREEN**

在 `WorkbenchPage.tsx` 的前台提醒中加入 `<span className="health-foreground-toast__context">健康提醒</span>`，保留标题和文案。

在 `app.css` 增加：

```css
.health-foreground-toast {
  width: clamp(280px, 28vw, 360px);
  max-width: calc(100vw - 48px);
  overflow-wrap: anywhere;
}
```

为 context、标题和文案设置现有字号层级，不新增动画。

Run:

```bash
node node_modules/vitest/vitest.mjs run --root apps/desktop src/workbench/WorkbenchPage.test.tsx
```

Expected: PASS。

Commit:

```bash
git add apps/desktop/src/workbench/WorkbenchPage.tsx apps/desktop/src/workbench/WorkbenchPage.test.tsx apps/desktop/src/app/app.css
git commit -m "fix: stabilize foreground reminder toast"
```

- [ ] **Step 5: 写 bundle 配置并构建验证版本化图标**

创建 `apps/desktop/src-tauri/Info.plist`，只覆盖 `CFBundleIconFile` 为 `peanut-desktop-v2.icns`。把 Tauri 和桌面包版本更新为 `0.1.2`，在 `bundle.resources` 映射 `icons/icon.icns` 到 `peanut-desktop-v2.icns`，在 `bundle.macOS.infoPlist` 指向 `Info.plist`。

Run:

```bash
node node_modules/typescript/bin/tsc -p apps/desktop/tsconfig.json --noEmit
node node_modules/vite/bin/vite.js build --config apps/desktop/vite.config.ts
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml
cargo check --manifest-path apps/desktop/src-tauri/Cargo.toml
node node_modules/@tauri-apps/cli/tauri.js build --config '{"build":{"beforeBuildCommand":""}}'
/usr/libexec/PlistBuddy -c 'Print :CFBundleIconFile' apps/desktop/src-tauri/target/release/bundle/macos/花生桌面.app/Contents/Info.plist
/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' apps/desktop/src-tauri/target/release/bundle/macos/花生桌面.app/Contents/Info.plist
shasum -a 256 apps/desktop/src-tauri/icons/icon.icns apps/desktop/src-tauri/target/release/bundle/macos/花生桌面.app/Contents/Resources/peanut-desktop-v2.icns
```

Expected: 构建 exit 0；图标文件名为 `peanut-desktop-v2.icns`，identifier 未改变，两个哈希一致。

Commit:

```bash
git add apps/desktop/src-tauri/Info.plist apps/desktop/src-tauri/tauri.conf.json apps/desktop/package.json package-lock.json
git commit -m "fix: version macOS notification icon resource"
```

- [ ] **Step 6: 全量验证、安装和记录**

运行完整前端与三个 workspace 包测试，确认测试数量与零失败；重新构建 `.app`。退出当前应用后删除旧安装目录，再用 `ditto` 安装，清除 quarantine、重新注册 LaunchServices、`touch` 并启动。

验收记录追加第二轮根因、命令结果、最终 plist、资源哈希与仍需用户目视确认的三项真实行为。

Commit:

```bash
git add docs/changes/0004-workbench-experience-and-brand-refresh/superpowers/reviews/workbench-experience-and-brand-refresh-acceptance.md
git commit -m "docs: record second 0004 acceptance fixes"
```

---

## 执行顺序与检查点

历史执行已完成 Task 1–6、Task 7A、Task 8、Task 7B.1–7B.5 和第一轮 Task 10，并在 Task 9 留下部分验收记录。当前只执行 Task 11；不得重新实现已完成任务。Task 9 只在 Task 11 的二维码真实系统剪贴板图片、前台聚焦应用内提醒、通知图标刷新以及既有真实生命周期矩阵全部通过后收口 Change 0004。

每个任务提交后先做该任务的 spec 一致性审查，再进入下一任务。Task 7A 的“计时器暂停”停止条件已经触发并完成 spec 修订与用户批准；后续如果实现需要 Rust 接管完整 `AppState`、新增第二状态文件或安排退出后通知，视为新的范围变化，必须再次停止并重新评审。

## Task 12: 第三轮验收修复

**Goal:** 修复健康提醒固定副标题、顶部工具行留白和 macOS 后台通知图标仍旧的问题。

**Architecture:** 保持 React 工作台和 Rust 原生调度器现有所有权不变；健康提醒标题栏副标题变为 Workbench 常量，动态摘要留在插件内容区；macOS 后台系统通知由 Rust 调度器直接调用 `mac-notification-sys` 的 `app_icon`，非 macOS 继续走 Tauri 通知 builder。

**Dependencies:** Task 11 已完成，`peanut-desktop-v2.icns` 已作为 bundle 资源进入安装包。

**Stop condition:** 如果必须更换 bundle identifier、清空系统通知权限或新增独立后台进程才能让图标刷新，停止并重新评审产品边界。

- [x] **Step 1: 写健康提醒标题栏 RED 测试**

在 `WorkbenchPage.test.tsx` 中扩展“顶部副文案”用例，定位 `health-reminder-main-drag-zone`，要求其文本包含“支持定时、间隔提醒”。

Run:

```bash
node ../../node_modules/vitest/vitest.mjs --config vite.config.ts src/workbench/WorkbenchPage.test.tsx -t "不再展示顶部副文案" --run
```

Expected: FAIL；当前标题栏副标题仍为动态“1 条已启用”。

- [x] **Step 2: 实现固定副标题并收紧健康提醒工具行**

在 `WorkbenchPage.tsx` 中删除健康提醒标题栏动态摘要，改为常量 `支持定时、间隔提醒`。在 `app.css` 只调整 `.health-reminder`、`.health-reminder__toolbar` 和 `.health-reminder__toolbar .secondary-button`，减少留白和按钮高度。

Run:

```bash
node ../../node_modules/vitest/vitest.mjs --config vite.config.ts src/workbench/WorkbenchPage.test.tsx -t "不再展示顶部副文案" --run
```

Expected: PASS。

- [x] **Step 3: 写通知图标资源 RED 测试**

在 `health_scheduler.rs` 中增加测试，要求通知图标路径 helper 解析到 `peanut-desktop-v2.icns`。

Run:

```bash
cargo test notification_icon_uses_versioned_bundle_resource --manifest-path apps/desktop/src-tauri/Cargo.toml
```

Expected: FAIL；当前不存在通知图标路径 helper。

- [x] **Step 4: 实现 macOS 显式 app_icon 发送路径**

在 `apps/desktop/src-tauri/Cargo.toml` 增加 macOS target dependency `mac-notification-sys = "0.6.15"`。在 `health_scheduler.rs` 中：

- 保留非 macOS 的 Tauri notification builder 路径。
- macOS 下解析 bundle `Resource` 目录内的 `peanut-desktop-v2.icns`。
- 设置 `mac_notification_sys::Notification.app_icon()` 后发送。
- `AlreadySet` 应用标识错误视为非致命，其他错误进入现有运行时错误路径。

Run:

```bash
cargo test notification_icon_uses_versioned_bundle_resource --manifest-path apps/desktop/src-tauri/Cargo.toml
```

Expected: PASS。

- [x] **Step 5: 全量验证、构建、安装和记录**

运行完整前端、共享包、TypeScript、Vite、Rust、`cargo check` 和 Tauri app build。覆盖安装 `/Applications/花生桌面.app`，验证 `Info.plist` 和资源哈希；启动后用真实后台健康提醒复验通知发送路径，最终图标外观由用户目视确认。

## Task 13: 第四轮验收修复

**Goal:** 修复健康提醒顶部工具行仍偏高，以及 macOS 后台通知图标被旧 `Personal Work Console.app` 同 identifier 注册污染的问题。

**Architecture:** 保持产品代码中的提醒调度和 bundle identifier 不变；UI 只压缩健康提醒局部 CSS；通知图标通过本地安装清理保证同一 identifier 下不再保留旧品牌 app。

**Dependencies:** Task 12 已完成，当前安装包版本仍为 `0.1.2`，bundle 资源 `peanut-desktop-v2.icns` 已存在。

**Stop condition:** 如果必须更换 bundle identifier、清空通知权限、清空用户数据或删除非本项目 app，停止并重新评审。

- [x] **Step 1: 定位通知图标根因**

检查 `/Applications` 与 LaunchServices：

```bash
mdfind "kMDItemCFBundleIdentifier == 'com.personalworkconsole.desktop'"
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -dump | rg -n -C 8 "com\\.personalworkconsole\\.desktop|Personal Work Console|花生桌面"
```

Expected: 发现 `/Applications/Personal Work Console.app` 与旧构建产物仍使用同一 identifier 和旧 `icon.icns`。

- [x] **Step 2: 写健康提醒工具行 RED 测试**

在 `WorkbenchPage.test.tsx` 中增加静态 CSS 回归测试，要求 `.health-reminder__toolbar` 和其中 `.secondary-button` 使用 26px 紧凑高度。

Run:

```bash
node - <<'NODE'
const { readFileSync } = require('fs');
const css = readFileSync('apps/desktop/src/app/app.css', 'utf8');
const toolbar = /\.health-reminder__toolbar\s*{[^}]*min-height:\s*26px;[^}]*padding-bottom:\s*0;/s;
const button = /\.health-reminder__toolbar \.secondary-button\s*{[^}]*height:\s*26px;[^}]*min-height:\s*26px;[^}]*padding:\s*0 10px;/s;
if (!toolbar.test(css) || !button.test(css)) process.exit(1);
NODE
```

Expected: FAIL；旧 CSS 只有 `min-height: 32px` 和 `padding-bottom: 4px`。

- [x] **Step 3: 实现健康提醒工具行 26px 紧凑高度**

只修改 `app.css` 中 `.health-reminder`、`.health-reminder__toolbar`、`.health-reminder__toolbar .secondary-button` 和 `.health-reminder__section`。

Run: 同 Step 2。

Expected: PASS。

- [x] **Step 4: 添加 macOS 本地安装清理脚本**

新增 `scripts/install-local-macos.sh`，职责：

- 退出当前 `com.personalworkconsole.desktop` app。
- 将 `/Applications/Personal Work Console.app` 注销后移动为 `.app.disabled`，避免继续被系统识别为 app bundle。
- 删除仓库 release bundle 目录下残留的 `Personal Work Console.app`。
- 覆盖安装 `/Applications/花生桌面.app`。
- 重新注册 LaunchServices，重启 NotificationCenter，并打开新版 app。

Run:

```bash
test -x scripts/install-local-macos.sh
bash -n scripts/install-local-macos.sh
```

Expected: PASS。

- [x] **Step 5: 全量验证、构建、安装和记录**

运行 Workbench 测试、前端全量测试、共享包测试、TypeScript、Vite、Rust 测试、`cargo check` 和 Tauri release build。执行 `scripts/install-local-macos.sh` 安装到 `/Applications` 后验证旧 app 不再出现在 `mdfind` 结果中，并记录第四轮验收结果。

## Task 14: 第五轮验收修复：切换通知身份并迁移旧数据

**Goal:** 使用新的 bundle identifier 建立新的 macOS 通知身份，同时把旧 `com.personalworkconsole.desktop` 数据迁移到新 `com.peanutdesktop.desktop` 数据目录。

**Architecture:** 只改三类边界：Tauri 配置、Rust 状态读取入口、本地安装脚本。状态迁移集中在 `load_app_state` 前置步骤，React、插件层和健康提醒调度不新增迁移逻辑。

**Dependencies:** Task 13 已完成；当前图标资源 `peanut-desktop-v2.icns` 正确，旧 identifier 已被证明仍会让 macOS 通知显示旧身份图标。

**Stop condition:** 如果需要清空系统通知权限、删除用户数据、重写健康提醒调度器或新增后台常驻进程，停止并重新评审。

- [x] **Step 1: 写旧数据迁移 RED 测试**

在 `apps/desktop/src-tauri/src/lib.rs` 的测试模块中新增测试，覆盖：

```rust
#[test]
fn legacy_state_path_uses_old_identifier_next_to_current_identifier() {
    let current = PathBuf::from("/tmp/app-data/com.peanutdesktop.desktop/app-state.json");

    let legacy = legacy_data_file_path(&current).expect("应推导旧状态路径");

    assert_eq!(
        legacy,
        PathBuf::from("/tmp/app-data/com.personalworkconsole.desktop/app-state.json")
    );
}

#[test]
fn migrate_legacy_state_copies_old_state_when_current_missing() {
    let dir = unique_test_dir();
    let current = dir.join("com.peanutdesktop.desktop").join("app-state.json");
    let legacy = dir
        .join("com.personalworkconsole.desktop")
        .join("app-state.json");
    fs::create_dir_all(legacy.parent().expect("旧目录应存在")).expect("应创建旧目录");
    fs::write(&legacy, r#"{"workspace":{"id":"main"}}"#).expect("应写入旧状态");

    migrate_legacy_app_state_if_needed(&current, &legacy).expect("应迁移旧状态");

    assert_eq!(
        fs::read_to_string(&current).expect("应读取新状态"),
        r#"{"workspace":{"id":"main"}}"#
    );

    fs::remove_dir_all(dir).expect("应清理测试目录");
}

#[test]
fn migrate_legacy_state_does_not_overwrite_existing_current_state() {
    let dir = unique_test_dir();
    let current = dir.join("com.peanutdesktop.desktop").join("app-state.json");
    let legacy = dir
        .join("com.personalworkconsole.desktop")
        .join("app-state.json");
    fs::create_dir_all(current.parent().expect("新目录应存在")).expect("应创建新目录");
    fs::create_dir_all(legacy.parent().expect("旧目录应存在")).expect("应创建旧目录");
    fs::write(&current, r#"{"workspace":{"id":"new"}}"#).expect("应写入新状态");
    fs::write(&legacy, r#"{"workspace":{"id":"old"}}"#).expect("应写入旧状态");

    migrate_legacy_app_state_if_needed(&current, &legacy).expect("迁移应跳过已有新状态");

    assert_eq!(
        fs::read_to_string(&current).expect("应读取新状态"),
        r#"{"workspace":{"id":"new"}}"#
    );

    fs::remove_dir_all(dir).expect("应清理测试目录");
}

#[test]
fn migrate_legacy_state_is_noop_when_legacy_missing() {
    let dir = unique_test_dir();
    let current = dir.join("com.peanutdesktop.desktop").join("app-state.json");
    let legacy = dir
        .join("com.personalworkconsole.desktop")
        .join("app-state.json");

    migrate_legacy_app_state_if_needed(&current, &legacy).expect("旧状态缺失时应静默跳过");

    assert!(!current.exists(), "旧状态缺失时不应创建新状态");

    if dir.exists() {
        fs::remove_dir_all(dir).expect("应清理测试目录");
    }
}
```

Run:

```bash
cargo test legacy_state --manifest-path apps/desktop/src-tauri/Cargo.toml
```

Expected: FAIL，原因是 `legacy_data_file_path` 和 `migrate_legacy_app_state_if_needed` 尚未实现。

- [x] **Step 2: 实现最小迁移逻辑**

修改 `apps/desktop/src-tauri/src/lib.rs`：

- 新增 `const LEGACY_BUNDLE_IDENTIFIER: &str = "com.personalworkconsole.desktop";`
- 新增 `legacy_data_file_path(current_path: &Path) -> Option<PathBuf>`，从新状态路径的父目录再上一级拼旧 identifier。
- 新增 `migrate_legacy_app_state_if_needed(current_path: &Path, legacy_path: &Path) -> Result<(), String>`。
- 在 `load_app_state` 中读取新状态前调用迁移；`save_app_state` 不反写旧目录。

Run:

```bash
cargo test legacy_state --manifest-path apps/desktop/src-tauri/Cargo.toml
```

Expected: PASS。

- [x] **Step 3: 更新 bundle 配置与安装脚本**

修改：

- `apps/desktop/src-tauri/tauri.conf.json`：`identifier` 改为 `com.peanutdesktop.desktop`，`version` 改为 `0.1.3`。
- `apps/desktop/package.json` 与根 `package-lock.json`：桌面 app 版本改为 `0.1.3`。
- `scripts/install-local-macos.sh`：安装前同时退出 `com.peanutdesktop.desktop` 和 `com.personalworkconsole.desktop`。

Run:

```bash
node - <<'NODE'
const c = require('./apps/desktop/src-tauri/tauri.conf.json');
const w = c.app.windows[0];
if (c.productName !== '花生桌面') process.exit(1);
if (c.identifier !== 'com.peanutdesktop.desktop') process.exit(1);
if (c.version !== '0.1.3') process.exit(1);
if (w.title !== '花生桌面' || w.width !== 1500 || w.height !== 1000) process.exit(1);
const resources = JSON.stringify(c.bundle.resources);
if (!resources.includes('peanut-desktop-v2.icns')) process.exit(1);
NODE
bash -n scripts/install-local-macos.sh
```

Expected: PASS。

- [x] **Step 4: 全量验证与 release build**

Run:

```bash
for dir in packages/plugin-contract packages/storage packages/workbench-core apps/desktop; do
  (cd "$dir" && node ../../node_modules/vitest/vitest.mjs --run)
done
(cd apps/desktop && node ../../node_modules/typescript/bin/tsc --noEmit)
(cd apps/desktop && node ../../node_modules/vite/bin/vite.js build)
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml
cargo check --manifest-path apps/desktop/src-tauri/Cargo.toml
(cd apps/desktop && node ../../node_modules/@tauri-apps/cli/tauri.js build --config '{"build":{"beforeBuildCommand":""}}')
```

Expected: 全部 exit 0。

- [x] **Step 5: 安装到本地并验证**

Run:

```bash
scripts/install-local-macos.sh
plutil -extract CFBundleIdentifier raw -o - /Applications/花生桌面.app/Contents/Info.plist
plutil -extract CFBundleIconFile raw -o - /Applications/花生桌面.app/Contents/Info.plist
test -f "/Applications/花生桌面.app/Contents/Resources/peanut-desktop-v2.icns"
shasum -a 256 apps/desktop/src-tauri/icons/icon.icns "/Applications/花生桌面.app/Contents/Resources/peanut-desktop-v2.icns"
mdfind "kMDItemCFBundleIdentifier == 'com.peanutdesktop.desktop'"
test -f "$HOME/Library/Application Support/com.peanutdesktop.desktop/app-state.json"
```

Expected:

- `CFBundleIdentifier` 输出 `com.peanutdesktop.desktop`。
- `CFBundleIconFile` 输出 `peanut-desktop-v2.icns`。
- 两个图标哈希一致。
- `mdfind` 至少包含 `/Applications/花生桌面.app`。
- 旧数据存在时，新数据目录已生成 `app-state.json`。

- [x] **Step 6: 记录第五轮验收结果**

更新：

- `docs/changes/0004-workbench-experience-and-brand-refresh/superpowers/reviews/workbench-experience-and-brand-refresh-acceptance.md`
- `docs/changes/0004-workbench-experience-and-brand-refresh/README.md`
- `docs/README.md`
- 根 `AGENTS.md` 的当前 0004 路由描述如需调整，保持指向当前增量 PRD、spec、plan。

记录实际命令、exit code、Info.plist 输出、哈希和剩余风险：新 identifier 需要用户在 macOS 中重新授权通知；最终通知左侧图标由用户下一次系统通知目视验收。
