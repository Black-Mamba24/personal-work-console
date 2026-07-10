# MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 构建 Personal Work Console 的 macOS 桌面客户端 MVP，完成可持久化工作台、插件库、设置入口，以及健康提醒、JSON 工具、二维码生成器三个内置插件。

**Architecture:** 采用 Tauri + React + TypeScript。React 负责工作台 UI、插件 UI 和网格布局；Tauri 只提供桌面能力桥接，包括 macOS 通知和剪贴板写入；核心状态、插件 manifest、布局规则和本地存储通过 TypeScript 纯逻辑隔离，便于单测和后续演进。

**Tech Stack:** Tauri CLI 2.11.4、`@tauri-apps/api` 2.11.1、React 19.2.7、Vite 8.1.4、TypeScript 7.0.2、Vitest 4.1.10、React Testing Library 16.3.2、react-grid-layout 2.2.3、qrcode 1.5.4、jsqr 1.4.0。

## Global Constraints

- MVP 目标平台是 macOS；Windows/Linux 不在 MVP 范围内。
- 第一屏必须是工作台，不是落地页。
- 插件库是默认收起的抽屉，不是常驻侧边栏。
- UI 和交互必须遵循 `docs/changes/0001-mvp/superpowers/specs/mvp-ui-interaction-design.md`。
- 工作台使用不可见网格；普通模式不可拖拽，布局编辑模式可以移动和调整尺寸。
- MVP 只做内置插件注册表，不做第三方插件包加载、插件市场或插件签名。
- MVP 三个内置插件每个只保留一个默认插件实例，不做同一插件多实例管理。
- MVP 不包含 AI 模型调用、API Key、密钥管理、模型网关、云同步或账号体系。
- JSON 输入/输出、二维码输入、二维码解码结果、上传图片字节不持久化，不写日志。
- 健康提醒标题和文案是用户明确配置的数据，必须本地持久化。
- 二维码 MVP 必验图片类型是 PNG/JPEG；WebP 不作为验收前置。
- 正式代码不得从 `prototypes/` 导入。
- 所有文档和代码注释默认使用中文，专有名词、API 名称和协议字段可保留英文。

---

## File Structure

本计划会创建或修改以下主要文件。每个任务只触碰自己负责的文件，除非后续任务需要接入前序产物。

```text
package.json
package-lock.json
.gitignore
apps/
  desktop/
    package.json
    index.html
    vite.config.ts
    tsconfig.json
    src/
      main.tsx
      test/setup.ts
      app/App.tsx
      app/App.test.tsx
      app/app.css
      app/platform.ts
      workbench/WorkbenchPage.tsx
      workbench/WorkbenchPage.test.tsx
      workbench/PluginDrawer.tsx
      workbench/SettingsDialog.tsx
      plugins/health/HealthReminderPlugin.tsx
      plugins/health/reminderEngine.ts
      plugins/health/reminderEngine.test.ts
      plugins/json/JsonToolsPlugin.tsx
      plugins/json/jsonTools.ts
      plugins/json/jsonTools.test.ts
      plugins/qr/QrCodePlugin.tsx
      plugins/qr/qrTools.ts
      plugins/qr/qrTools.test.ts
    src-tauri/
      Cargo.toml
      tauri.conf.json
      capabilities/default.json
      src/main.rs
      src/lib.rs
packages/
  plugin-contract/
    package.json
    src/index.ts
    src/index.test.ts
  workbench-core/
    package.json
    src/index.ts
    src/index.test.ts
  storage/
    package.json
    src/index.ts
    src/index.test.ts
docs/changes/0001-mvp/superpowers/plans/mvp-implementation.md
```

## Task 1: 仓库基线和工作区声明

**Files:**
- Modify: `.gitignore`
- Create: `package.json`
- Review-only add: `AGENTS.md`, `README.md`, `docs/**`, `apps/README.md`, `packages/README.md`, `prototypes/**`

**Interfaces:**
- Consumes: 当前未提交的 PRD、插件文档、Superpowers spec 和原型代码。
- Produces: npm workspace 根配置；干净的基线提交，供后续任务用 diff 审查。

- [ ] **Step 1: 更新 `.gitignore`，避免提交本地 IDE 状态**

将 `.gitignore` 调整为：

```gitignore
node_modules/
dist/
.DS_Store
*.log
.idea/
apps/desktop/src-tauri/target/
```

- [ ] **Step 2: 创建根 `package.json`**

创建 `package.json`：

```json
{
  "name": "personal-work-console",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "workspaces": [
    "apps/*",
    "packages/*"
  ],
  "scripts": {
    "test": "npm run test --workspaces --if-present",
    "build": "npm run build --workspace apps/desktop",
    "dev": "npm run dev --workspace apps/desktop",
    "tauri": "npm run tauri --workspace apps/desktop"
  }
}
```

- [ ] **Step 3: 验证 workspace 配置**

Run:

```bash
npm pkg get workspaces
```

Expected:

```text
[
  "apps/*",
  "packages/*"
]
```

- [ ] **Step 4: 创建基线提交**

Run:

```bash
git add .gitignore package.json AGENTS.md README.md apps/README.md packages/README.md prototypes docs
git status --short
```

Expected: 不包含 `.idea/`，且包含本项目文档、原型、根配置。

Run:

```bash
git commit -m "docs: add personal work console mvp baseline"
```

Expected: commit 成功。若仓库没有配置 Git 用户名或邮箱，先按本机 Git 提示配置后重跑 commit。

## Task 2: 创建 Tauri React 桌面应用脚手架

**Files:**
- Create: `apps/desktop/package.json`
- Create: `apps/desktop/index.html`
- Create: `apps/desktop/vite.config.ts`
- Create: `apps/desktop/tsconfig.json`
- Create: `apps/desktop/src/main.tsx`
- Create: `apps/desktop/src/test/setup.ts`
- Create: `apps/desktop/src/app/App.tsx`
- Create: `apps/desktop/src/app/App.test.tsx`
- Create: `apps/desktop/src/app/app.css`
- Create: `apps/desktop/src-tauri/Cargo.toml`
- Create: `apps/desktop/src-tauri/tauri.conf.json`
- Create: `apps/desktop/src-tauri/capabilities/default.json`
- Create: `apps/desktop/src-tauri/src/main.rs`
- Create: `apps/desktop/src-tauri/src/lib.rs`

**Interfaces:**
- Consumes: 根 workspace。
- Produces: 可运行的桌面应用壳层；`App` 组件作为后续工作台入口。

- [ ] **Step 1: 创建 Tauri 应用**

Run:

```bash
npm create tauri-app@4.6.2 apps/desktop -- --template react-ts --manager npm --yes --tauri-version 2 --identifier com.personalworkconsole.desktop
```

Expected: `apps/desktop` 下生成 React + Tauri 项目，命令不进入交互式提问。

- [ ] **Step 2: 固定依赖版本**

Run:

```bash
npm install --workspace apps/desktop @tauri-apps/api@2.11.1 @tauri-apps/plugin-notification@2.3.3 @tauri-apps/plugin-clipboard-manager@2.3.2 react@19.2.7 react-dom@19.2.7 react-grid-layout@2.2.3 qrcode@1.5.4 jsqr@1.4.0 lucide-react@1.23.0
npm install --workspace apps/desktop --save-dev @tauri-apps/cli@2.11.4 @vitejs/plugin-react@6.0.3 typescript@7.0.2 vite@8.1.4 vitest@4.1.10 jsdom@29.1.1 @testing-library/react@16.3.2 @testing-library/jest-dom@6.9.1 @types/react@19.2.17 @types/react-dom@19.2.3 @types/react-grid-layout@1.3.6 @types/qrcode@1.5.6
```

Expected: 生成或更新根 `package-lock.json`，`apps/desktop/package.json` 依赖版本与命令一致。

- [ ] **Step 3: 固定 Tauri crate 名称**

确保 `apps/desktop/src-tauri/Cargo.toml` 中的 package 和 lib 配置如下：

```toml
[package]
name = "personal-work-console"
version = "0.1.0"
description = "Personal Work Console"
authors = ["Personal Work Console"]
edition = "2021"

[lib]
name = "personal_work_console_lib"
crate-type = ["staticlib", "cdylib", "rlib"]
```

如果脚手架生成了其他 package 元数据，保留必要的依赖配置，但 crate 名称必须使用上面的值，保证后续 `personal_work_console_lib::run()` 可编译。

- [ ] **Step 4: 设置测试入口**

确保 `apps/desktop/vite.config.ts` 包含：

```ts
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    globals: true,
  },
});
```

创建 `apps/desktop/src/test/setup.ts`：

```ts
import "@testing-library/jest-dom/vitest";
```

- [ ] **Step 5: 创建最小 App**

将 `apps/desktop/src/app/App.tsx` 写为：

```tsx
import "./app.css";

export function App() {
  return (
    <main className="app-shell">
      <header className="top-bar">
        <div>
          <p className="eyebrow">Personal Work Console</p>
          <h1>个人工作台</h1>
        </div>
      </header>
      <section aria-label="工作台" className="workbench-placeholder">
        工作台加载中
      </section>
    </main>
  );
}
```

确保 `apps/desktop/src/main.tsx` 渲染 `App`：

```tsx
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
```

- [ ] **Step 6: 写失败测试**

创建 `apps/desktop/src/app/App.test.tsx`：

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "./App";

describe("App", () => {
  it("启动后第一屏展示个人工作台", () => {
    render(<App />);

    expect(screen.getByRole("heading", { name: "个人工作台" })).toBeInTheDocument();
    expect(screen.getByLabelText("工作台")).toHaveTextContent("工作台加载中");
  });
});
```

- [ ] **Step 7: 运行测试和构建**

Run:

```bash
npm run test --workspace apps/desktop -- --run
npm run build --workspace apps/desktop
```

Expected: 两条命令都 PASS。

- [ ] **Step 8: Commit**

```bash
git add package.json package-lock.json apps/desktop
git commit -m "feat: scaffold tauri desktop app"
```

## Task 3: 定义插件契约和内置插件注册表

**Files:**
- Create: `packages/plugin-contract/package.json`
- Create: `packages/plugin-contract/src/index.ts`
- Create: `packages/plugin-contract/src/index.test.ts`
- Modify: `apps/desktop/tsconfig.json`
- Modify: `apps/desktop/package.json`

**Interfaces:**
- Consumes: npm workspace。
- Produces:
  - `PluginId`
  - `PluginManifest`
  - `PluginInstance`
  - `LayoutItem`
  - `builtInPluginManifests`
  - `getBuiltInPluginManifest(pluginId: PluginId): PluginManifest`

- [ ] **Step 1: 创建 package**

创建 `packages/plugin-contract/package.json`：

```json
{
  "name": "@pwc/plugin-contract",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "main": "src/index.ts",
  "types": "src/index.ts",
  "scripts": {
    "test": "vitest --run src/index.test.ts"
  },
  "devDependencies": {
    "vitest": "4.1.10"
  }
}
```

- [ ] **Step 2: 写失败测试**

创建 `packages/plugin-contract/src/index.test.ts`：

```ts
import { describe, expect, it } from "vitest";
import { builtInPluginManifests, getBuiltInPluginManifest } from "./index";

describe("builtInPluginManifests", () => {
  it("只注册三个 MVP 内置插件", () => {
    expect(builtInPluginManifests.map((item) => item.id)).toEqual([
      "health-reminder",
      "json-tools",
      "qr-code-generator",
    ]);
  });

  it("JSON 工具声明 clipboard:write 权限", () => {
    expect(getBuiltInPluginManifest("json-tools").permissions).toEqual(["clipboard:write"]);
  });

  it("二维码生成器声明用户选择文件和剪贴板权限", () => {
    expect(getBuiltInPluginManifest("qr-code-generator").permissions).toEqual([
      "file:read:user-selected",
      "clipboard:write",
    ]);
  });
});
```

- [ ] **Step 3: 实现契约**

创建 `packages/plugin-contract/src/index.ts`：

```ts
export type PluginId = "health-reminder" | "json-tools" | "qr-code-generator";

export type PluginPermission =
  | "notification:send"
  | "clipboard:write"
  | "file:read:user-selected";

export type PluginManifest = {
  id: PluginId;
  name: string;
  version: string;
  kind: "builtin";
  layout: {
    defaultW: number;
    defaultH: number;
    minW: number;
    minH: number;
    maxW?: number;
    maxH?: number;
  };
  permissions: PluginPermission[];
};

export type LayoutItem = {
  instanceId: string;
  x: number;
  y: number;
  w: number;
  h: number;
  minW: number;
  minH: number;
  maxW?: number;
  maxH?: number;
};

export type PluginInstance = {
  instanceId: string;
  pluginId: PluginId;
  title: string;
  enabled: boolean;
  visibleOnWorkbench: boolean;
  config: Record<string, unknown>;
  lastLayout: LayoutItem | null;
  createdAt: string;
  updatedAt: string;
};

export const builtInPluginManifests: PluginManifest[] = [
  {
    id: "health-reminder",
    name: "健康提醒",
    version: "0.1.0",
    kind: "builtin",
    layout: { defaultW: 4, defaultH: 3, minW: 3, minH: 2, maxW: 8, maxH: 8 },
    permissions: ["notification:send"],
  },
  {
    id: "json-tools",
    name: "JSON 工具",
    version: "0.1.0",
    kind: "builtin",
    layout: { defaultW: 4, defaultH: 3, minW: 3, minH: 2, maxW: 8, maxH: 8 },
    permissions: ["clipboard:write"],
  },
  {
    id: "qr-code-generator",
    name: "二维码生成器",
    version: "0.1.0",
    kind: "builtin",
    layout: { defaultW: 4, defaultH: 4, minW: 3, minH: 3, maxW: 8, maxH: 8 },
    permissions: ["file:read:user-selected", "clipboard:write"],
  },
];

export function getBuiltInPluginManifest(pluginId: PluginId): PluginManifest {
  const manifest = builtInPluginManifests.find((item) => item.id === pluginId);
  if (!manifest) {
    throw new Error(`未知内置插件: ${pluginId}`);
  }
  return manifest;
}
```

- [ ] **Step 4: 运行测试**

Run:

```bash
npm run test --workspace @pwc/plugin-contract
```

Expected: PASS。

- [ ] **Step 5: Commit**

```bash
git add packages/plugin-contract apps/desktop/package.json apps/desktop/tsconfig.json package-lock.json
git commit -m "feat: define builtin plugin contract"
```

## Task 4: 实现本地状态模型和存储适配器

**Files:**
- Create: `packages/storage/package.json`
- Create: `packages/storage/src/index.ts`
- Create: `packages/storage/src/index.test.ts`
- Modify: `apps/desktop/src-tauri/src/lib.rs`

**Interfaces:**
- Consumes: `PluginInstance`, `LayoutItem` from `@pwc/plugin-contract`。
- Produces:
  - `AppState`
  - `createEmptyAppState(nowIso: string): AppState`
  - `MemoryStorageAdapter`
  - Tauri commands: `load_app_state`, `save_app_state`, `get_data_file_path`

- [ ] **Step 1: 创建 package**

创建 `packages/storage/package.json`：

```json
{
  "name": "@pwc/storage",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "main": "src/index.ts",
  "types": "src/index.ts",
  "scripts": {
    "test": "vitest --run src/index.test.ts"
  },
  "dependencies": {
    "@pwc/plugin-contract": "0.1.0"
  },
  "devDependencies": {
    "vitest": "4.1.10"
  }
}
```

- [ ] **Step 2: 写失败测试**

创建 `packages/storage/src/index.test.ts`：

```ts
import { describe, expect, it } from "vitest";
import { createEmptyAppState, MemoryStorageAdapter } from "./index";

describe("createEmptyAppState", () => {
  it("创建单一主工作台和空插件实例", () => {
    const state = createEmptyAppState("2026-07-09T00:00:00.000Z");

    expect(state.workspace.id).toBe("main");
    expect(state.pluginInstances).toEqual([]);
    expect(state.layout).toEqual([]);
    expect(state.healthReminderRules).toEqual([]);
  });
});

describe("MemoryStorageAdapter", () => {
  it("保存和读取应用状态", async () => {
    const adapter = new MemoryStorageAdapter();
    const state = createEmptyAppState("2026-07-09T00:00:00.000Z");

    await adapter.save(state);

    await expect(adapter.load()).resolves.toEqual(state);
  });
});
```

- [ ] **Step 3: 实现 TypeScript 存储模型**

创建 `packages/storage/src/index.ts`：

```ts
import type { LayoutItem, PluginInstance } from "@pwc/plugin-contract";

export type HealthReminderRule = {
  id: string;
  pluginInstanceId: string;
  enabled: boolean;
  mode: "interval" | "fixed-time";
  title: string;
  message: string;
  intervalMinutes: number | null;
  fixedTime: string | null;
  lastTriggeredAt: string | null;
  nextTriggerAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type DiagnosticCounters = {
  pluginInstancesAdded: number;
  layoutSaves: number;
  healthNotificationsSent: number;
  jsonFormatOperations: number;
  jsonCompressOperations: number;
  qrGenerateOperations: number;
  qrDecodeOperations: number;
  notificationPermissionFailures: number;
};

export type AppState = {
  workspace: {
    id: "main";
    name: "个人工作台";
    createdAt: string;
    updatedAt: string;
  };
  pluginInstances: PluginInstance[];
  layout: LayoutItem[];
  healthReminderRules: HealthReminderRule[];
  diagnostics: DiagnosticCounters;
};

export interface StorageAdapter {
  load(): Promise<AppState | null>;
  save(state: AppState): Promise<void>;
}

export function createEmptyAppState(nowIso: string): AppState {
  return {
    workspace: {
      id: "main",
      name: "个人工作台",
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    pluginInstances: [],
    layout: [],
    healthReminderRules: [],
    diagnostics: {
      pluginInstancesAdded: 0,
      layoutSaves: 0,
      healthNotificationsSent: 0,
      jsonFormatOperations: 0,
      jsonCompressOperations: 0,
      qrGenerateOperations: 0,
      qrDecodeOperations: 0,
      notificationPermissionFailures: 0,
    },
  };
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

- [ ] **Step 4: 增加 Tauri 文件持久化命令**

在 `apps/desktop/src-tauri/src/lib.rs` 中实现：

```rust
use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

fn data_file_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?;
    fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
    Ok(dir.join("app-state.json"))
}

#[tauri::command]
fn get_data_file_path(app: AppHandle) -> Result<String, String> {
    data_file_path(&app).map(|path| path.to_string_lossy().to_string())
}

#[tauri::command]
fn load_app_state(app: AppHandle) -> Result<Option<String>, String> {
    let path = data_file_path(&app)?;
    if !path.exists() {
        return Ok(None);
    }
    fs::read_to_string(path).map(Some).map_err(|error| error.to_string())
}

#[tauri::command]
fn save_app_state(app: AppHandle, state_json: String) -> Result<(), String> {
    let path = data_file_path(&app)?;
    fs::write(path, state_json).map_err(|error| error.to_string())
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .invoke_handler(tauri::generate_handler![
            get_data_file_path,
            load_app_state,
            save_app_state
        ])
        .run(tauri::generate_context!())
        .expect("运行 Tauri 应用失败");
}
```

确保 `apps/desktop/src-tauri/src/main.rs` 调用：

```rust
fn main() {
    personal_work_console_lib::run();
}
```

- [ ] **Step 5: 运行测试和 Rust 检查**

Run:

```bash
npm run test --workspace @pwc/storage
cd apps/desktop/src-tauri && cargo check
```

Expected: 两条命令都 PASS。

- [ ] **Step 6: Commit**

```bash
git add packages/storage apps/desktop/src-tauri package-lock.json
git commit -m "feat: add local app state storage"
```

## Task 5: 实现工作台核心状态转换

**Files:**
- Create: `packages/workbench-core/package.json`
- Create: `packages/workbench-core/src/index.ts`
- Create: `packages/workbench-core/src/index.test.ts`

**Interfaces:**
- Consumes: `AppState` from `@pwc/storage`；`PluginId`, `PluginManifest`, `LayoutItem` from `@pwc/plugin-contract`。
- Produces:
  - `createDefaultPluginInstance(pluginId, nowIso): PluginInstance`
  - `addOrRestorePlugin(state, pluginId, nowIso): AppState`
  - `removePluginFromWorkbench(state, instanceId, nowIso): AppState`
  - `updateLayout(state, layout, nowIso): AppState`
  - `resetLayout(state, nowIso): AppState`
  - `getPluginDrawerStatus(state, pluginId): "not-added" | "visible" | "hidden"`

- [ ] **Step 1: 创建 package**

创建 `packages/workbench-core/package.json`：

```json
{
  "name": "@pwc/workbench-core",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "main": "src/index.ts",
  "types": "src/index.ts",
  "scripts": {
    "test": "vitest --run src/index.test.ts"
  },
  "dependencies": {
    "@pwc/plugin-contract": "0.1.0",
    "@pwc/storage": "0.1.0"
  },
  "devDependencies": {
    "vitest": "4.1.10"
  }
}
```

- [ ] **Step 2: 写失败测试**

创建 `packages/workbench-core/src/index.test.ts`：

```ts
import { describe, expect, it } from "vitest";
import { createEmptyAppState } from "@pwc/storage";
import {
  addOrRestorePlugin,
  getPluginDrawerStatus,
  removePluginFromWorkbench,
  updateLayout,
} from "./index";

const now = "2026-07-09T00:00:00.000Z";

describe("workbench core", () => {
  it("添加内置插件时创建默认实例和布局", () => {
    const state = addOrRestorePlugin(createEmptyAppState(now), "json-tools", now);

    expect(state.pluginInstances).toHaveLength(1);
    expect(state.pluginInstances[0]).toMatchObject({
      instanceId: "json-tools-main",
      pluginId: "json-tools",
      visibleOnWorkbench: true,
    });
    expect(state.layout[0]).toMatchObject({ instanceId: "json-tools-main", w: 4, h: 3 });
  });

  it("已显示插件不会重复创建第二个实例", () => {
    const first = addOrRestorePlugin(createEmptyAppState(now), "json-tools", now);
    const second = addOrRestorePlugin(first, "json-tools", now);

    expect(second.pluginInstances).toHaveLength(1);
  });

  it("从工作台移除插件时保留配置和上次布局", () => {
    const added = addOrRestorePlugin(createEmptyAppState(now), "json-tools", now);
    const moved = updateLayout(added, [{ ...added.layout[0], x: 4, y: 2 }], now);
    const removed = removePluginFromWorkbench(moved, "json-tools-main", now);

    expect(removed.pluginInstances[0].visibleOnWorkbench).toBe(false);
    expect(removed.pluginInstances[0].lastLayout).toMatchObject({ x: 4, y: 2 });
    expect(removed.layout).toEqual([]);
  });

  it("恢复已移除插件时使用同一个实例", () => {
    const added = addOrRestorePlugin(createEmptyAppState(now), "json-tools", now);
    const removed = removePluginFromWorkbench(added, "json-tools-main", now);
    const restored = addOrRestorePlugin(removed, "json-tools", now);

    expect(restored.pluginInstances).toHaveLength(1);
    expect(restored.pluginInstances[0].instanceId).toBe("json-tools-main");
    expect(getPluginDrawerStatus(restored, "json-tools")).toBe("visible");
  });
});
```

- [ ] **Step 3: 实现核心函数**

创建 `packages/workbench-core/src/index.ts`，函数签名必须和本任务接口一致。默认实例 ID 使用 `${pluginId}-main`，默认标题来自 manifest，默认布局来自 manifest。

核心行为必须满足：

```ts
addOrRestorePlugin(emptyState, "json-tools", now).pluginInstances[0].instanceId === "json-tools-main";
getPluginDrawerStatus(stateWithVisibleJsonTool, "json-tools") === "visible";
getPluginDrawerStatus(stateWithHiddenJsonTool, "json-tools") === "hidden";
getPluginDrawerStatus(emptyState, "json-tools") === "not-added";
```

- [ ] **Step 4: 运行测试**

Run:

```bash
npm run test --workspace @pwc/workbench-core
```

Expected: PASS。

- [ ] **Step 5: Commit**

```bash
git add packages/workbench-core package-lock.json
git commit -m "feat: add workbench state core"
```

## Task 6: 接入工作台 UI、插件抽屉和设置入口

**Files:**
- Modify: `apps/desktop/src/app/App.tsx`
- Modify: `apps/desktop/src/app/App.test.tsx`
- Modify: `apps/desktop/src/app/app.css`
- Create: `apps/desktop/src/app/platform.ts`
- Create: `apps/desktop/src/workbench/WorkbenchPage.tsx`
- Create: `apps/desktop/src/workbench/WorkbenchPage.test.tsx`
- Create: `apps/desktop/src/workbench/PluginDrawer.tsx`
- Create: `apps/desktop/src/workbench/SettingsDialog.tsx`
- Modify: `apps/desktop/package.json`
- Modify: `package-lock.json`

**Interfaces:**
- Consumes: `@pwc/plugin-contract`, `@pwc/storage`, `@pwc/workbench-core`。
- Produces:
  - `WorkbenchPage`
  - `PlatformBridge`
  - `createTauriPlatformBridge(): PlatformBridge`
  - top-level UI for workbench, plugin drawer, layout edit mode, settings dialog。

- [ ] **Step 1: 定义平台桥 TypeScript 接口**

实现本任务前先阅读 `docs/changes/0001-mvp/superpowers/specs/mvp-ui-interaction-design.md`，并按其中的顶部工具栏、插件卡片、插件库抽屉、设置弹窗、悬浮快速入口和可访问性要求落地。

先安装本任务测试需要的用户交互库：

```bash
npm install --workspace apps/desktop --save-dev @testing-library/user-event@14.6.1
```

创建 `apps/desktop/src/app/platform.ts`：

```ts
import { invoke } from "@tauri-apps/api/core";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from "@tauri-apps/plugin-notification";
import type { AppState } from "@pwc/storage";

export type NotificationPayload = {
  title: string;
  body: string;
};

export interface PlatformBridge {
  loadAppState(): Promise<AppState | null>;
  saveAppState(state: AppState): Promise<void>;
  getDataFilePath(): Promise<string>;
  getNotificationPermissionStatus(): Promise<"granted" | "denied" | "prompt">;
  sendDesktopNotification(payload: NotificationPayload): Promise<void>;
  writeClipboard(text: string): Promise<void>;
}

export function createTauriPlatformBridge(): PlatformBridge {
  return {
    async loadAppState() {
      const raw = await invoke<string | null>("load_app_state");
      return raw ? (JSON.parse(raw) as AppState) : null;
    },
    async saveAppState(state) {
      await invoke("save_app_state", { stateJson: JSON.stringify(state) });
    },
    async getDataFilePath() {
      return invoke<string>("get_data_file_path");
    },
    async getNotificationPermissionStatus() {
      const granted = await isPermissionGranted();
      if (granted) {
        return "granted";
      }
      const permission = await requestPermission();
      return permission === "granted" ? "granted" : "denied";
    },
    async sendDesktopNotification(payload) {
      sendNotification({ title: payload.title, body: payload.body });
    },
    async writeClipboard(text) {
      await writeText(text);
    },
  };
}
```

- [ ] **Step 2: 写工作台 UI 测试**

创建 `apps/desktop/src/workbench/WorkbenchPage.test.tsx`，覆盖三个行为：

```tsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { createEmptyAppState } from "@pwc/storage";
import { WorkbenchPage } from "./WorkbenchPage";
import type { PlatformBridge } from "../app/platform";

function bridge(): PlatformBridge {
  return {
    loadAppState: vi.fn(async () => createEmptyAppState("2026-07-09T00:00:00.000Z")),
    saveAppState: vi.fn(async () => undefined),
    getDataFilePath: vi.fn(async () => "/tmp/personal-work-console/app-state.json"),
    getNotificationPermissionStatus: vi.fn(async () => "granted"),
    sendDesktopNotification: vi.fn(async () => undefined),
    writeClipboard: vi.fn(async () => undefined),
  };
}

describe("WorkbenchPage", () => {
  it("插件库默认收起，打开后可以添加 JSON 工具", async () => {
    render(<WorkbenchPage platform={bridge()} />);

    expect(screen.queryByRole("dialog", { name: "插件库" })).not.toBeInTheDocument();
    await userEvent.click(await screen.findByRole("button", { name: "打开插件库" }));
    await userEvent.click(screen.getByRole("button", { name: "添加 JSON 工具" }));

    expect(screen.getByLabelText("工作台")).toHaveTextContent("JSON 工具");
  });

  it("已添加插件不会重复添加第二个实例", async () => {
    render(<WorkbenchPage platform={bridge()} />);

    await userEvent.click(await screen.findByRole("button", { name: "打开插件库" }));
    await userEvent.click(screen.getByRole("button", { name: "添加 JSON 工具" }));

    expect(screen.getByRole("button", { name: "JSON 工具已添加" })).toBeDisabled();
  });

  it("设置入口展示本地数据路径和通知权限", async () => {
    render(<WorkbenchPage platform={bridge()} />);

    await userEvent.click(await screen.findByRole("button", { name: "打开设置" }));

    expect(screen.getByRole("dialog", { name: "设置" })).toBeInTheDocument();
    expect(screen.getByText("/tmp/personal-work-console/app-state.json")).toBeInTheDocument();
    expect(screen.getByText("granted")).toBeInTheDocument();
  });
});
```

- [ ] **Step 3: 实现 WorkbenchPage 和抽屉**

实现要求：

```ts
type WorkbenchPageProps = {
  platform: PlatformBridge;
};
```

`WorkbenchPage` 必须：

- 首次加载时调用 `platform.loadAppState()`。
- 无已保存状态时使用 `createEmptyAppState(new Date().toISOString())`。
- 添加、移除、恢复插件后调用 `platform.saveAppState(nextState)`。
- 默认不显示插件库抽屉。
- 顶部提供按钮：`打开插件库`、`进入布局编辑`、`退出布局编辑`、`打开设置`。
- 普通模式下插件卡片不显示拖拽控制；布局编辑模式下渲染可拖拽网格。
- 使用 `react-grid-layout`，不显示真实网格线。

- [ ] **Step 4: App 接入工作台**

将 `apps/desktop/src/app/App.tsx` 改为：

```tsx
import { createTauriPlatformBridge } from "./platform";
import type { PlatformBridge } from "./platform";
import { WorkbenchPage } from "../workbench/WorkbenchPage";
import "./app.css";

type AppProps = {
  platform?: PlatformBridge;
};

export function App({ platform = createTauriPlatformBridge() }: AppProps) {
  return <WorkbenchPage platform={platform} />;
}
```

同时更新 `apps/desktop/src/app/App.test.tsx`，用测试内存 `PlatformBridge` 注入 `App`，避免 jsdom 测试直接调用 Tauri bridge。`apps/desktop/src/main.tsx` 继续渲染 `<App />`，由默认参数创建真实 Tauri bridge。

- [ ] **Step 5: 运行测试和构建**

Run:

```bash
npm run test --workspace apps/desktop -- --run
npm run build --workspace apps/desktop
```

Expected: PASS。

- [ ] **Step 6: Commit**

```bash
git add apps/desktop package-lock.json
git commit -m "feat: add workbench shell"
```

## Task 7: 实现健康提醒插件

**Files:**
- Create: `apps/desktop/src/plugins/health/reminderEngine.ts`
- Create: `apps/desktop/src/plugins/health/reminderEngine.test.ts`
- Create: `apps/desktop/src/plugins/health/HealthReminderPlugin.tsx`
- Modify: `apps/desktop/src/workbench/WorkbenchPage.tsx`
- Modify: `apps/desktop/src/app/app.css`

**Interfaces:**
- Consumes: `HealthReminderRule` from `@pwc/storage`; `PlatformBridge`。
- Produces:
  - `calculateNextTriggerAt(rule, now): string | null`
  - `createIntervalRule(input, now): HealthReminderRule`
  - `createFixedTimeRule(input, now): HealthReminderRule`
  - `HealthReminderPlugin`

- [ ] **Step 1: 写提醒时间计算测试**

创建 `apps/desktop/src/plugins/health/reminderEngine.test.ts`：

```ts
import { describe, expect, it } from "vitest";
import { calculateNextTriggerAt, createFixedTimeRule, createIntervalRule } from "./reminderEngine";

describe("reminderEngine", () => {
  it("间隔提醒从保存时刻加间隔计算下一次触发", () => {
    const rule = createIntervalRule(
      { title: "站起来", message: "喝水走动", intervalMinutes: 45, enabled: true },
      new Date("2026-07-09T10:00:00.000Z"),
    );

    expect(rule.nextTriggerAt).toBe("2026-07-09T10:45:00.000Z");
  });

  it("固定时间今天未到时安排今天触发", () => {
    const rule = createFixedTimeRule(
      { title: "喝水", message: "补充水分", fixedTime: "18:30", enabled: true },
      new Date("2026-07-09T10:00:00.000Z"),
    );

    expect(rule.nextTriggerAt).toBe("2026-07-09T18:30:00.000Z");
  });

  it("固定时间今天已过时安排明天触发", () => {
    const rule = createFixedTimeRule(
      { title: "复盘", message: "收尾", fixedTime: "18:30", enabled: true },
      new Date("2026-07-09T20:00:00.000Z"),
    );

    expect(rule.nextTriggerAt).toBe("2026-07-10T18:30:00.000Z");
  });

  it("停用规则没有下一次触发时间", () => {
    const rule = createIntervalRule(
      { title: "休息", message: "看远处", intervalMinutes: 30, enabled: false },
      new Date("2026-07-09T10:00:00.000Z"),
    );

    expect(calculateNextTriggerAt(rule, new Date("2026-07-09T10:00:00.000Z"))).toBeNull();
  });
});
```

- [ ] **Step 2: 实现提醒引擎**

`reminderEngine.ts` 必须校验：

- 标题非空。
- 文案非空。
- 间隔分钟数为正整数。
- 固定时间匹配 `HH:mm`，小时 `00` 到 `23`，分钟 `00` 到 `59`。

函数签名：

```ts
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
```

- [ ] **Step 3: 实现插件 UI**

`HealthReminderPlugin` props：

```ts
type HealthReminderPluginProps = {
  rules: HealthReminderRule[];
  onRulesChange: (rules: HealthReminderRule[]) => void;
  platform: PlatformBridge;
};
```

UI 必须提供：

- 创建间隔提醒。
- 创建固定时间提醒。
- 编辑标题、文案、启用状态。
- 删除规则前二次确认。
- 展示下一次触发时间。
- 通知权限不可用时显示明确提示。

- [ ] **Step 4: 接入调度**

在 `WorkbenchPage` 中为健康提醒注册 `setInterval` 轮询，每 30 秒检查启用规则：

```ts
const CHECK_INTERVAL_MS = 30_000;
```

触发规则：

- 当前时间大于等于 `nextTriggerAt` 时调用 `platform.sendDesktopNotification({ title, body: message })`。
- 触发后重新计算下一次触发。
- 应用运行期间错过的旧提醒不连续补发。

- [ ] **Step 5: 运行测试和手动通知验证**

Run:

```bash
npm run test --workspace apps/desktop -- --run src/plugins/health/reminderEngine.test.ts
npm run build --workspace apps/desktop
```

Manual:

```bash
npm run tauri --workspace apps/desktop -- dev
```

Expected:

- 创建 1 分钟间隔提醒后，macOS 右上角出现通知。
- 停用提醒后不再通知。
- 完全退出应用后不触发通知。

- [ ] **Step 6: Commit**

```bash
git add apps/desktop/src/plugins/health apps/desktop/src/workbench apps/desktop/src/app
git commit -m "feat: add health reminder plugin"
```

## Task 8: 实现 JSON 工具插件

**Files:**
- Create: `apps/desktop/src/plugins/json/jsonTools.ts`
- Create: `apps/desktop/src/plugins/json/jsonTools.test.ts`
- Create: `apps/desktop/src/plugins/json/JsonToolsPlugin.tsx`
- Modify: `apps/desktop/src/workbench/WorkbenchPage.tsx`
- Modify: `apps/desktop/src/app/app.css`

**Interfaces:**
- Consumes: `PlatformBridge.writeClipboard`。
- Produces:
  - `formatJson(input: string): JsonTransformResult`
  - `compressJson(input: string): JsonTransformResult`
  - `JsonToolsPlugin`

- [ ] **Step 1: 写 JSON 转换测试**

创建 `apps/desktop/src/plugins/json/jsonTools.test.ts`：

```ts
import { describe, expect, it } from "vitest";
import { compressJson, formatJson } from "./jsonTools";

describe("jsonTools", () => {
  it("格式化 JSON 对象", () => {
    expect(formatJson('{"name":"pwc","enabled":true}')).toEqual({
      ok: true,
      output: '{\n  "name": "pwc",\n  "enabled": true\n}',
    });
  });

  it("格式化 JSON 原始值", () => {
    expect(formatJson("true")).toEqual({ ok: true, output: "true" });
  });

  it("压缩合法 JSON", () => {
    expect(compressJson('{\n  "name": "pwc"\n}')).toEqual({ ok: true, output: '{"name":"pwc"}' });
  });

  it("非法 JSON 返回错误且不产生输出", () => {
    const result = formatJson("{bad");

    expect(result.ok).toBe(false);
    expect(result.output).toBeNull();
    expect(result.error).toContain("JSON");
  });
});
```

- [ ] **Step 2: 实现 JSON 纯逻辑**

创建 `apps/desktop/src/plugins/json/jsonTools.ts`：

```ts
export type JsonTransformResult =
  | { ok: true; output: string }
  | { ok: false; output: null; error: string };

export function formatJson(input: string): JsonTransformResult {
  try {
    return { ok: true, output: JSON.stringify(JSON.parse(input), null, 2) };
  } catch (error) {
    return { ok: false, output: null, error: `JSON 解析失败: ${(error as Error).message}` };
  }
}

export function compressJson(input: string): JsonTransformResult {
  try {
    return { ok: true, output: JSON.stringify(JSON.parse(input)) };
  } catch (error) {
    return { ok: false, output: null, error: `JSON 解析失败: ${(error as Error).message}` };
  }
}
```

- [ ] **Step 3: 实现插件 UI**

`JsonToolsPlugin` 必须：

- 使用本地 React state 保存输入和输出。
- 点击 `格式化` 时调用 `formatJson`。
- 点击 `压缩` 时调用 `compressJson`。
- 解析失败时保留用户输入，不覆盖上一份合法输出。
- 输出为空时禁用 `复制输出`。
- 点击 `复制输出` 时调用 `platform.writeClipboard(output)`。
- 不把输入、输出写入 `AppState`。

- [ ] **Step 4: 运行测试**

Run:

```bash
npm run test --workspace apps/desktop -- --run src/plugins/json/jsonTools.test.ts
npm run build --workspace apps/desktop
```

Expected: PASS。

- [ ] **Step 5: Commit**

```bash
git add apps/desktop/src/plugins/json apps/desktop/src/workbench apps/desktop/src/app
git commit -m "feat: add json tools plugin"
```

## Task 9: 实现二维码生成器插件

**Files:**
- Create: `apps/desktop/src/plugins/qr/qrTools.ts`
- Create: `apps/desktop/src/plugins/qr/qrTools.test.ts`
- Create: `apps/desktop/src/plugins/qr/QrCodePlugin.tsx`
- Modify: `apps/desktop/src/workbench/WorkbenchPage.tsx`
- Modify: `apps/desktop/src/app/app.css`

**Interfaces:**
- Consumes: `PlatformBridge.writeClipboard`。
- Produces:
  - `createQrDataUrl(input: string): Promise<QrGenerateResult>`
  - `decodeQrFromImageData(imageData: ImageData): QrDecodeResult`
  - `QrCodePlugin`

- [ ] **Step 1: 写二维码纯逻辑测试**

创建 `apps/desktop/src/plugins/qr/qrTools.test.ts`：

```ts
import { describe, expect, it } from "vitest";
import { createQrDataUrl, decodeQrFromImageData } from "./qrTools";

describe("qrTools", () => {
  it("空输入不生成二维码", async () => {
    await expect(createQrDataUrl("")).resolves.toEqual({
      ok: false,
      dataUrl: null,
      error: "请输入要生成二维码的内容",
    });
  });

  it("非空输入生成 data URL", async () => {
    const result = await createQrDataUrl("hello");

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.dataUrl).toMatch(/^data:image\\/png;base64,/);
    }
  });

  it("没有二维码的图片数据返回错误", () => {
    const imageData = new ImageData(new Uint8ClampedArray(100 * 100 * 4), 100, 100);

    expect(decodeQrFromImageData(imageData)).toEqual({
      ok: false,
      text: null,
      error: "未识别到二维码",
    });
  });
});
```

- [ ] **Step 2: 实现二维码纯逻辑**

创建 `apps/desktop/src/plugins/qr/qrTools.ts`：

```ts
import jsQR from "jsqr";
import QRCode from "qrcode";

export type QrGenerateResult =
  | { ok: true; dataUrl: string }
  | { ok: false; dataUrl: null; error: string };

export type QrDecodeResult =
  | { ok: true; text: string }
  | { ok: false; text: null; error: string };

export async function createQrDataUrl(input: string): Promise<QrGenerateResult> {
  if (!input) {
    return { ok: false, dataUrl: null, error: "请输入要生成二维码的内容" };
  }

  try {
    return { ok: true, dataUrl: await QRCode.toDataURL(input) };
  } catch (error) {
    return { ok: false, dataUrl: null, error: `二维码生成失败: ${(error as Error).message}` };
  }
}

export function decodeQrFromImageData(imageData: ImageData): QrDecodeResult {
  const result = jsQR(imageData.data, imageData.width, imageData.height);
  if (!result) {
    return { ok: false, text: null, error: "未识别到二维码" };
  }
  return { ok: true, text: result.data };
}
```

- [ ] **Step 3: 实现插件 UI**

`QrCodePlugin` 必须：

- 默认进入生成模式。
- 输入变化时调用 `createQrDataUrl` 并展示二维码图片。
- 输入为空时展示空状态。
- 解码模式只接受 `image/png` 和 `image/jpeg`。
- 上传图片后通过 `FileReader` 和 `canvas.getImageData` 得到 `ImageData`，再调用 `decodeQrFromImageData`。
- 图片无法读取时展示 `图片无法读取`。
- 无二维码时展示 `未识别到二维码`。
- 复制源字符串或解码字符串时调用 `platform.writeClipboard`。
- 不把输入、解码结果或图片字节写入 `AppState`。

- [ ] **Step 4: 运行测试和手动解码验证**

Run:

```bash
npm run test --workspace apps/desktop -- --run src/plugins/qr/qrTools.test.ts
npm run build --workspace apps/desktop
```

Manual:

```bash
npm run tauri --workspace apps/desktop -- dev
```

Expected:

- 输入 `hello` 后实时出现二维码。
- 上传本插件生成的 PNG 二维码后，解码结果是 `hello`。
- 上传非二维码 PNG 后显示 `未识别到二维码`。

- [ ] **Step 5: Commit**

```bash
git add apps/desktop/src/plugins/qr apps/desktop/src/workbench apps/desktop/src/app
git commit -m "feat: add qr code plugin"
```

## Task 10: MVP 验收、隐私审查和文档收口

**Files:**
- Modify: `docs/changes/0001-mvp/prd/mvp-prd.md`
- Modify: `docs/changes/0001-mvp/superpowers/specs/mvp-technical-design.md`
- Create: `docs/changes/0001-mvp/superpowers/reviews/mvp-acceptance.md`

**Interfaces:**
- Consumes: 前 9 个任务的实现。
- Produces: 一份验收记录，说明每条 MVP 验收标准的验证方式和结果。

- [ ] **Step 1: 创建验收记录文件**

创建 `docs/changes/0001-mvp/superpowers/reviews/mvp-acceptance.md`，包含以下结构：

```markdown
# MVP 验收记录

## 自动化验证

- `npm test`：
- `npm run build`：
- `npm run tauri --workspace apps/desktop -- build`：

## 手动验证

- 启动后第一屏是工作台：
- 插件库默认收起：
- 添加三个内置插件：
- 已添加插件不能重复添加第二个实例：
- 移除插件后配置保留：
- 恢复插件后使用原实例：
- 布局编辑模式可移动和调整尺寸：
- 设置中展示本地数据路径：
- 设置中展示通知权限：
- 健康提醒触发 macOS 通知：
- JSON 格式化、压缩、复制：
- 二维码生成、解码、复制：

## 对抗性审查

- 未引入 AI/API Key/模型网关：
- 未引入远程服务：
- 未从 `prototypes/` 导入正式代码：
- JSON 和二维码用户内容未持久化：
- 健康提醒配置已本地持久化：
- 同一内置插件未创建多个实例：
```

- [ ] **Step 2: 运行完整自动化验证**

Run:

```bash
npm test
npm run build
npm run tauri --workspace apps/desktop -- build
```

Expected:

- `npm test` PASS。
- `npm run build` PASS。
- Tauri build 在 macOS 上 PASS，并稳定产出 `.app` 桌面应用构建物；`.dmg` 不作为 MVP 验收前置。

- [ ] **Step 3: 执行手动验收**

Run:

```bash
npm run tauri --workspace apps/desktop -- dev
```

按 `docs/changes/0001-mvp/superpowers/reviews/mvp-acceptance.md` 中的手动验证项逐项填写结果。每项只写 `通过`、`失败: <具体原因>` 或 `未验证: <阻塞原因>`。

- [ ] **Step 4: 对抗性审查**

Run:

```bash
rg -n "api key|API Key|model|模型网关|openai|deepseek|fetch\\(|axios|prototypes/" apps packages docs
```

Expected:

- `docs` 中允许出现非目标说明。
- `apps` 和 `packages` 中不应出现 AI/API Key/模型网关或从 `prototypes/` 导入正式代码。
- 如果出现 `fetch(`，必须证明它不是远程上报或远程插件调用；否则删除。

- [ ] **Step 5: 文档收口**

如果实现过程中因为技术事实调整了行为，修改 `docs/changes/0001-mvp/prd/mvp-prd.md` 和 `docs/changes/0001-mvp/superpowers/specs/mvp-technical-design.md`，使文档和最终实现一致。修改只允许收窄或澄清 MVP，不允许在本任务中扩大范围。

- [ ] **Step 6: Commit**

```bash
git add docs apps packages package.json package-lock.json
git commit -m "chore: complete mvp acceptance review"
```

## Self-Review

### Spec Coverage

- 工作台第一屏、插件抽屉、普通模式、编辑模式、布局持久化：Task 5、Task 6、Task 10 覆盖。
- 内置插件注册表、无同插件多实例：Task 3、Task 5、Task 6、Task 10 覆盖。
- 本地持久化、数据路径展示、重置布局：Task 4、Task 5、Task 6、Task 10 覆盖。
- 健康提醒规则、时间计算、macOS 通知、退出不补发：Task 7、Task 10 覆盖。
- JSON 格式化、压缩、错误保留、复制、不持久化：Task 8、Task 10 覆盖。
- 二维码生成、PNG/JPEG 解码、错误处理、复制、不持久化：Task 9、Task 10 覆盖。
- 不引入 AI/API Key、插件市场、第三方插件包、远程服务、原型代码依赖：Task 10 覆盖。

### Placeholder Scan

- 未发现未完成占位内容。
- 每个任务都有明确文件、接口、测试命令和提交命令。
- 代码步骤包含具体函数签名或代码块。

### Type Consistency

- 插件 ID 统一使用 `health-reminder`、`json-tools`、`qr-code-generator`。
- 默认实例 ID 统一使用 `${pluginId}-main`。
- `PlatformBridge` 在 Workbench、健康提醒、JSON 工具、二维码工具中使用同一接口。
- `AppState` 由 `@pwc/storage` 提供，工作台核心只通过纯函数转换状态。
