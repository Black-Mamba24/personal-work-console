# 花生桌面工作台体验与品牌更新实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在不破坏旧工作台数据的前提下，交付卡片级锁定、三个插件的体验修复、真实 macOS 通知闭环以及“花生桌面”品牌。

**Architecture:** 保持 `plugin-contract → storage → workbench-core → desktop` 四层边界；锁定状态进入 `LayoutItem`，组件临时状态留在插件内部。通知修复必须先完成原生边界诊断，再只修改被证据证明有问题的层。

**Tech Stack:** TypeScript 7、React 19、Vitest 4、react-grid-layout 2、Tauri 2、Rust、lucide-react、jsQR。

## Global Constraints

- Change ID 固定为 `0004-workbench-experience-and-brand-refresh`。
- 唯一实施依据是 `docs/changes/0004-workbench-experience-and-brand-refresh/superpowers/specs/workbench-experience-and-brand-refresh.md`。
- 不新增运行时依赖、状态管理库、数据库、动画库、云服务或后台常驻服务。
- Tauri identifier 必须保持 `com.personalworkconsole.desktop`。
- 默认窗口必须为 `1500×1000`，不新增最小尺寸。
- 所有新文档与代码注释使用中文；协议字段、API 名称和错误原文可保留英文。
- 每项行为变更先写失败测试，再做最小实现；每个任务结束时单独提交。
- 不修改 `prototypes/`，不清理与本 change 无关的代码。
- 通知真实 `.app` 验收未通过时，不得关闭 change。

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

- `apps/desktop/src-tauri/tauri.conf.json`：产品名、窗口标题与尺寸。
- `apps/desktop/src-tauri/capabilities/default.json`：只有通知诊断证明需要时才修改。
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
- Create: `docs/changes/0004-workbench-experience-and-brand-refresh/superpowers/reviews/workbench-experience-and-brand-refresh-acceptance.md`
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

在 `花生桌面.app` 中执行：JSON 格式化自动复制、JSON 压缩自动复制、二维码图片 `Command+V`、通知首次授权、通知前台/最小化/隐藏/退出四状态。

Expected: 全部符合 Task 7 和 spec 第 14 节；无法执行的项目必须保持 change 未完成。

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

## 执行顺序与检查点

严格按 Task 1 → 9 执行。Task 1–3 建立持久化与工作台基础；Task 4–6 完成插件体验；Task 7 是带停止条件的原生可靠性门禁；Task 8 完成品牌；Task 9 统一验收与收口。

每个任务提交后先做该任务的 spec 一致性审查，再进入下一任务。通知 Task 7 如果触发“计时器暂停”停止条件，必须暂停整份计划，修订 spec 并重新获得用户批准。
