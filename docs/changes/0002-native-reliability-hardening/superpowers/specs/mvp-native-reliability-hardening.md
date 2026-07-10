# Personal Work Console MVP 原生可靠性修复设计

## 1. 文档状态

- 日期：2026-07-10
- 状态：已接受，进入实施
- 触发来源：2026-07-10 基于 MVP spec、当前实现与 CodeGraph 调用链完成的 code review
- 关联 PRD：`docs/changes/0002-native-reliability-hardening/prd/mvp-prd.md`
- 关联技术方案：`docs/changes/0001-mvp/superpowers/specs/mvp-technical-design.md`
- 关联 UI/交互设计：`docs/changes/0001-mvp/superpowers/specs/mvp-ui-interaction-design.md`
- 关联实施计划：`docs/changes/0002-native-reliability-hardening/superpowers/plans/mvp-native-reliability-hardening.md`

用户已明确要求生成本 spec 并立即按 Subagent-Driven 执行，因此本文件以既有 code review 和实施计划为已批准设计基线，不增加新的用户确认暂停点。

## 2. 用户问题

当前代码的浏览器组件测试和前端构建全部通过，但真实 macOS `.app` 的关键闭环仍存在缺口：

1. Tauri capability 未授权剪贴板写入和通知初始状态查询，mock 测试无法发现原生 ACL 拒绝。
2. 首次安装用户没有显式请求通知权限的入口。
3. 应用退出或睡眠期间错过的提醒会在恢复后补发，违反插件需求。
4. 本地状态损坏时工作台会永久停留在加载中；保存失败被静默吞掉；Rust 直接覆盖原文件。
5. `package-lock.json` 绑定内部 registry，公共网络环境无法直接安装依赖。
6. 插件恢复发生碰撞时统一追加到底部，没有选择最近可用网格位置。
7. 仓库保留了没有生产调用者的存储适配器和 quick-entry 死代码。

本轮目标不是扩展 MVP，而是让已经声明的本地优先、通知、复制、提醒和持久化行为在真实桌面包中成立。

## 3. 基本事实与假设

### 3.1 已验证事实

- 正式应用使用 Tauri 2、React 19 和 TypeScript 7。
- `PlatformBridge` 是前端访问 Tauri 与桌面能力的唯一现有边界。
- 健康提醒由 `WorkbenchPage` 中的 30 秒轮询驱动。
- 状态文件为本地 `app-state.json`，Rust 层返回原始 JSON 字符串，TypeScript 层解析。
- JSON 和二维码内容只存在于组件内存，不进入 `AppState`。
- MVP 只有三个内置插件，每个插件只有一个默认实例。
- 当前锁定的 `@tauri-apps/plugin-notification@2.3.3` 在 macOS 上使用 Web Notification API 请求权限和发送简单通知；默认权限状态查询会调用 Tauri command。

### 3.2 本轮明确假设

- 用户授权通知必须由显式点击触发，不能在读取状态、后台轮询或提醒到期时自动弹框。
- “应用退出期间错过”包括加载状态时发现 `nextTriggerAt` 已经过期。
- “睡眠恢复”使用相邻轮询时间差大于 `2 × 30 秒` 判定；这是 MVP 内部常量，不做配置项。
- 错过提醒只更新 `nextTriggerAt` 与 `updatedAt`，不得更新 `lastTriggeredAt` 或发送成功计数。
- 损坏状态不能自动重置为空状态，因为自动重置可能覆盖用户原文件。
- 保存失败保留内存中的最新状态，并提供显式重试；不实现自动退避重试。
- 目标平台只有 macOS，因此原子替换不增加 Windows 兼容分支。

## 4. 范围

### 4.1 本轮范围

- 使用公共 npm registry 重新生成可复现锁文件。
- 为主窗口增加以下最小 Tauri capability：
  - `clipboard-manager:allow-write-text`
  - `notification:allow-is-permission-granted`
- 在 `PlatformBridge` 增加显式通知授权方法。
- 在健康提醒权限状态条中增加“开启通知”操作。
- 启动时跳过应用退出期间错过的提醒。
- 轮询长时间中断后跳过睡眠期间错过的提醒。
- 对 `AppState` 做运行时结构校验，并兼容缺失的诊断计数。
- 加载失败时展示错误与“重试加载”，且不覆盖状态文件。
- 保存失败时展示错误与“重试保存”。
- Rust 使用同目录临时文件、`sync_all` 和 `rename` 保存状态。
- 插件恢复碰撞时选择最近的不重叠位置。
- 删除未使用的 `StorageAdapter`、`MemoryStorageAdapter`、quick-entry refs 和转发函数。
- 重新执行全量自动化、Rust、Tauri `.app` 与原生交互验收。

### 4.2 非目标

- 不迁移到 Rust 定时器、系统后台任务或定时通知 API。
- 不增加 menu-bar、开机启动、通知历史、补发队列或稍后提醒。
- 不增加通用 schema 框架、迁移框架或 `schemaVersion`。
- 不增加 Finder 跳转或 macOS 系统设置 deep link。
- 不增加剪贴板读取、通知 channel、通知 action 或其他 Tauri 权限。
- 不改变 JSON/二维码临时内容的持久化边界。
- 不重构 `WorkbenchPage` 的整体组件结构。
- 不改动 `prototypes/` 或 `.codegraph/`。

## 5. 方案比较与选择

### 5.1 方案 A：在现有边界内做最小可靠性修复（采用）

- 保留 `PlatformBridge`、前端轮询和 JSON 状态文件。
- 在现有文件中增加小型纯函数和错误状态。
- Rust 只负责可靠文件写入。
- 不新增依赖。

优点：改动可追溯到已确认缺陷，风险和迁移成本最低；现有测试体系可以直接扩展。

缺点：前端轮询仍然依赖 WebView 生命周期，未来若增加真正后台常驻能力，需要重新评估原生调度。

### 5.2 方案 B：把提醒调度和状态模型整体迁移到 Rust（不采用）

优点：后台与睡眠生命周期更接近原生。

缺点：需要跨语言复制数据模型、迁移调度状态、增加更多 command 和测试层，超出本轮“修复现有 MVP”的范围。

### 5.3 方案 C：只补 capability 和几个异常捕获（不采用）

优点：代码量最少。

缺点：无法修复过期提醒补发、部分写入破坏状态、无重试反馈和布局恢复偏差，不能达到本地优先产品的可靠性要求。

## 6. 设计

### 6.1 原生权限与通知授权

`apps/desktop/src-tauri/capabilities/default.json` 只增加当前调用链实际需要的两项权限：

```json
[
  "core:default",
  "clipboard-manager:allow-write-text",
  "notification:allow-is-permission-granted"
]
```

不使用 `notification:default`，也不增加当前 macOS guest JS 未调用的 `allow-notify` 或 `allow-request-permission`。

`PlatformBridge` 增加：

```ts
requestNotificationPermission(): Promise<NotificationPermissionStatus>;
```

行为：

- `getNotificationPermissionStatus()` 只读，不弹框。
- `requestNotificationPermission()` 只能由用户点击“开启通知”触发。
- 返回 `granted` 后健康提醒权限状态条消失。
- 返回 `denied` 后继续展示系统设置文字指引，不重复请求。
- 请求异常时在权限条内展示“无法请求通知权限”，不得静默失败。
- `sendDesktopNotification()` 不负责请求权限；后台到期时缺少权限仍按失败计数处理。

### 6.2 状态解码边界

`packages/storage` 增加：

```ts
decodeAppState(raw: string): AppState;
```

解码器只承担当前结构的运行时安全：

- JSON 语法必须合法。
- `workspace.id` 必须为 `main`，工作台名称和时间字段必须是字符串。
- `pluginInstances`、`layout`、`healthReminderRules` 必须是数组，且数组元素的当前必需字段类型正确。
- 插件 ID 只能是三个内置插件 ID。
- `diagnostics` 可以缺失单项；缺失或非法单项回退为 `0`。
- 不对时间字符串做日历语义校验，不引入版本迁移。

加载失败数据流：

```text
Rust 读取原始文件
  → PlatformBridge 调用 decodeAppState
    → 成功：进入工作台
    → 失败：WorkbenchPage 保持 appState=null，展示错误和重试
```

禁止在解码失败时调用 `createEmptyAppState()` 并保存，因为这会破坏用户原文件。

### 6.3 保存队列与原子写入

前端继续使用单一串行保存队列，避免旧状态后写覆盖新状态。

保存行为：

1. 用户操作立即更新内存状态。
2. 状态进入串行保存队列。
3. 成功后清除保存错误，并按原行为展示成功 toast。
4. 失败后保留内存状态，展示“更改尚未保存”和“重试保存”。
5. 重试始终保存 `appStateRef.current` 指向的最新状态，不保存失败调用的旧快照。

Rust 写入行为：

```text
app-state.json.tmp（同目录）
  → write_all
  → sync_all
  → rename 为 app-state.json
```

同目录保证 `rename` 位于同一文件系统。成功后不得留下 `.tmp`；失败时原 `app-state.json` 不被预先截断。

### 6.4 错过提醒重排

`reminderEngine.ts` 增加两个纯函数：

```ts
isReminderDue(rule: HealthReminderRule, now: Date): boolean;

rescheduleMissedRules(
  rules: HealthReminderRule[],
  now: Date,
): { rules: HealthReminderRule[]; changed: boolean };
```

启动处理：

- 读取状态后、第一次渲染前检查过期规则。
- 过期的已启用规则使用 `calculateNextTriggerAt(rule, now)` 重新计算。
- 重排后的状态进入正常保存队列。
- 不发送通知，不改变 `lastTriggeredAt`，不增加通知成功/失败计数。

运行时处理：

- 正常相邻检查间隔不超过 60 秒：过期规则按现有行为发送一次并重算。
- 相邻检查间隔大于 60 秒：视为睡眠或长时间挂起，只重排过期规则，不发送。
- 已停用、无 `nextTriggerAt` 或非法时间戳的规则不触发。

### 6.5 最近可用布局位置

继续使用 12 列网格和现有碰撞判断，不引入新布局库。

算法：

1. 首选位置合法且不重叠时原样返回。
2. 枚举 `x=0..12-w`、`y=0..当前布局底部` 的有限候选。
3. 丢弃重叠候选。
4. 选择与首选坐标 Manhattan 距离最小的候选；相同距离按现有遍历顺序选择。
5. 理论上无候选时回退到 `x=0, y=当前布局底部`。

MVP 最多三个插件，直接扫描的复杂度足够，不增加空间索引。

### 6.6 依赖可复现性

使用公共 npm registry 重新生成 `package-lock.json`：

- 不改变 `package.json` 的直接依赖或版本。
- 锁文件中不得保留 `bnpm.byted.org`。
- `npm ci --registry=https://registry.npmjs.org` 必须在干净环境完成。

### 6.7 精简

删除以下没有生产价值的代码：

- `StorageAdapter` 和唯一实现 `MemoryStorageAdapter`，因为生产适配边界已经是 `PlatformBridge`。
- 只测试该内存适配器自身的测试。
- `QuickAction` 中未使用的联合成员和转发函数。
- 三个只赋值、从不读取的 quick-entry refs。

不删除与本轮无关的既有代码，不顺手重构工作台组件。

## 7. 数据与持久化影响

- `AppState` JSON 外形不增加字段、不删除字段。
- 缺失诊断计数读取为 `0`，下一次成功保存时写回完整计数集合。
- 健康提醒规则数据模型不变。
- 启动或睡眠恢复重排只修改 `nextTriggerAt`、`updatedAt` 和工作台 `updatedAt`。
- 通知授权状态不持久化到 `AppState`，继续以系统实时状态为准。
- JSON 和二维码用户内容仍不进入状态文件。
- 临时文件固定为 `app-state.json.tmp`，成功替换后删除。

## 8. 错误处理

### 8.1 通知

- `prompt`：展示说明和“开启通知”。
- `denied`：展示系统设置文字指引，不展示重复请求按钮。
- 请求异常：展示行内 alert。
- 发送异常：增加 `notificationPermissionFailures`，按现有语义安排下一次提醒，避免每 30 秒重复失败。

### 8.2 状态加载

- 读取 command 失败、JSON 解析失败或结构校验失败统一显示“无法读取本地工作台数据”。
- 用户可以重试加载。
- 不自动创建或保存空状态。

### 8.3 状态保存

- 保存失败显示窗口级 alert。
- 用户可以保存最新状态重试。
- 一个失败任务不能阻塞后续保存任务进入队列。
- 只有保存成功后才展示“已保存”类 toast。

## 9. 测试设计

### 9.1 单元测试

- `decodeAppState`：合法状态、损坏 JSON、缺少核心数组、非法嵌套字段、诊断默认值。
- 通知桥接：授权 granted、denied、请求异常。
- reminder engine：到期判断、错过间隔提醒、错过固定时间提醒、未到期对象保持引用。
- workbench core：三插件碰撞、恢复旧位置、12 列边界、不重叠。
- Rust：临时文件命名、成功保存后无临时文件、保存内容可读回。

### 9.2 组件/集成测试

- prompt 状态展示“开启通知”，点击后调用平台桥接并刷新状态。
- denied 状态不展示重复请求按钮。
- 加载失败展示错误，重试成功进入工作台。
- 保存失败展示错误，重试保存最新状态。
- 启动加载过期提醒时不发送、只保存新计划。
- 30 秒正常到期仍发送一次。
- 长轮询间隔后不发送、只重排。
- 保存队列继续保持串行顺序。

### 9.3 原生手动验收

- JSON 输出、二维码源文本和二维码解码结果可以写入 macOS 剪贴板。
- 首次通知授权出现系统弹框，允许后能收到通知，拒绝后显示指引。
- 应用完全退出跨过触发时间后重新启动不补发。
- macOS 睡眠跨过触发时间后唤醒不补发。
- `.app` 能稳定构建和启动。

## 10. 验收标准

### 10.1 原生能力

- 主窗口 capability 只包含 `core:default` 和本轮需要的两个插件权限。
- 三条复制路径在真实 `.app` 中成功。
- 首次安装用户能通过健康提醒卡片请求通知权限。
- 通知请求或发送失败不静默。

### 10.2 提醒

- 应用退出期间错过的提醒不补发。
- 睡眠或长时间挂起期间错过的提醒不补发。
- 错过提醒不会更新 `lastTriggeredAt` 或发送计数。
- 正常运行期间到期提醒仍发送一次。
- 重排后的下一次时间符合间隔或本地固定时间规则。

### 10.3 持久化

- 损坏状态不再导致无反馈的永久加载。
- 损坏状态不会被空状态覆盖。
- 保存失败可见且能重试最新状态。
- 成功保存不留下临时文件。
- 原文件不会在新内容完整写入前被截断。

### 10.4 工程质量

- 公共网络环境可运行 `npm ci`。
- 布局恢复不重叠、不越过 12 列，并选择最近候选。
- 未使用适配器和 refs 已删除。
- 前端、共享包、Rust 测试、前端构建和 Tauri `.app` 构建全部通过。
- `.codegraph/` 未被提交。

## 11. 验证命令

```bash
npm ci --registry=https://registry.npmjs.org
npm test
npm run build
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml
npm run tauri --workspace apps/desktop -- build
git diff --check
rg -n "bnpm\.byted\.org" package-lock.json
rg -n "api key|API Key|openai|deepseek|fetch\(|axios|prototypes/" apps packages
```

通过条件：测试和构建 exit 0；两个 `rg` 范围检查没有新增违规命中；原生手动验收结果记录到 `docs/changes/0002-native-reliability-hardening/superpowers/reviews/mvp-native-reliability-hardening-acceptance.md`。

## 12. 风险与缓解

1. WebView 后台计时仍可能受系统节流。MVP 通过“长间隔只重排”保证不补发；若未来要求无窗口后台精确定时，再单独设计原生调度。
2. 运行时解码器可能随数据模型变化而遗漏字段。新增持久化字段时必须同步类型、解码器和测试。
3. 保存失败时内存状态与磁盘状态暂时不同。窗口级错误和“重试保存”明确暴露该状态，不伪装为已保存。
4. 手动原生权限验收依赖可控制的 macOS 权限状态。无法重置权限时必须标记未验证，不能以 mock 测试替代。

## 13. 自我审查

- 占位符检查：没有未完成段落或待定值。
- 一致性检查：权限、提醒、持久化和布局接口与实施计划命名一致。
- 范围检查：未加入新依赖、后台服务、通用迁移框架或非 MVP 功能。
- 歧义检查：显式授权入口、60 秒恢复阈值、错过提醒字段更新、保存失败策略和最小 capability 已明确。
- 可验证性检查：每项行为都有自动化测试或原生手动验收路径。
