# 花生桌面工作台体验与品牌更新技术规格

## 1. 文档状态

- Change ID：`0004-workbench-experience-and-brand-refresh`
- 状态：原始 spec、原生提醒调度修订与 2026-07-12 验收修复增量均已获用户书面批准
- 日期：2026-07-12
- 产品参考：[Change 0004 增量产品需求](../../prd/iteration-prd.md)
- Logo 参考：[皇冠花生 Logo 概念稿](../../assets/peanut-logo-concept.png)

本文档是 Change 0004 唯一的代码实施指导文档。实施者不需要从历史 PRD 推断本次行为；历史文档只用于理解现状和未改变的产品边界。

## 2. 用户问题

当前版本存在四类直接影响使用的问题：

1. 工作台依赖全局编辑模式，卡片移动、缩放、移除和锁定缺少直接、局部且可持久化的控制。
2. 健康提醒真实通知闭环没有在打包 `.app` 中验证，用户已经复现 1 分钟提醒不出现；提醒列表同时存在信息密度不足。
3. JSON 与二维码插件存在多余复制步骤、文件选择状态错误，以及文字选择与卡片拖动冲突。
4. Personal Work Console 名称不易记忆，当前品牌没有可交付的专业 App 图标。
5. 本地安装验收发现：二维码真实剪贴板图片粘贴不可用、前台聚焦时看不到健康提醒、通知图标仍使用旧图标、插件库三态过于复杂，以及若干文案和视觉重复问题。

## 3. 目标与成功标准

### 3.1 目标

- 用卡片级锁定取代全局布局编辑模式。
- 持久化每张卡片的位置、尺寸和锁定状态，并无损迁移旧数据。
- 让插件内容操作与工作台拖动彻底隔离。
- 完成三个插件的已确认交互调整。
- 查清并修复真实 macOS 通知链路，禁止继续以 mock 测试代替原生验收。
- 把提醒计时从会随 WebView 挂起的页面计时器迁移到应用进程内的 Rust 调度器。
- 将所有用户可见品牌统一为“花生桌面”，同时保留数据连续性。

### 3.2 成功标准

- Change 0004 增量 PRD 第 5 节的全部产品验收标准有自动化或真实 `.app` 证据。
- 旧状态文件加载后布局不丢失，既有卡片默认锁定。
- 构建后的 `花生桌面.app` 可以读取原有应用数据。
- 1 分钟提醒在前台、最小化和隐藏状态下均产生真实 macOS 通知。
- 花生桌面窗口前台聚焦时，到期提醒通过应用内提醒可见；最小化和隐藏时继续通过系统通知可见。
- 完整测试、类型检查、前端构建、Rust 测试和 `.app` 构建通过。

## 4. 非目标

- 不引入新的状态管理库、数据库、UI 组件库或动画库。
- 不迁移到云存储、账号体系、远程服务或插件市场。
- 不删除设置弹窗及其底层能力，只移除当前入口。
- 不新增窗口最小尺寸限制。
- 不持久化 JSON 输入输出、二维码图片、解码结果、Toast 或通知权限状态。
- 不使用应用退出后仍会触发的系统级预约通知或独立后台进程。
- 不让 Rust 接管完整 `AppState`，不新增第二个持久化状态文件。
- 不重构与本次行为无关的工作台、插件协议或原型代码。
- 不直接复制 iconfont 或其他第三方平台的未授权图标资源。
- 不为每条健康提醒单独配置通知图标；通知图标统一来自 `.app` bundle。
- 不删除被移除插件的历史布局、配置或数据；插件库简化只改变用户可见分类和文案。

## 5. 总体架构

保持现有四层边界：

- `@pwc/plugin-contract`：声明布局和插件协议。
- `@pwc/storage`：解码、迁移并返回规范化的本地状态。
- `@pwc/workbench-core`：实现添加、恢复、移除、锁定和布局更新等纯状态变换。
- `apps/desktop`：负责 React 交互、Tauri 平台桥接、应用进程内提醒调度、品牌配置和原生验收。

新增的 `health_scheduler.rs` 只承担健康提醒运行时调度：接收当前规则快照、在 Rust 进程内计时、调用原生通知、保存本次进程的运行时结果。它不读写完整工作台状态，不建立独立持久化文件，也不成为新的通用任务调度框架。

`WorkbenchPage` 继续拥有并持久化 `AppState`。前端启动和规则变更时把健康提醒规则同步给 Rust；前端可运行时定期取回原生运行时快照并合并 `lastTriggeredAt`、`nextTriggerAt`、诊断增量和运行时错误。现有页面到期检查和 `sendDesktopNotification` 调度路径必须删除，保证每条规则只有一个调度所有者。

## 6. 数据模型与迁移

### 6.1 布局模型

`LayoutItem` 增加必填字段：

```ts
type LayoutItem = {
  instanceId: string;
  x: number;
  y: number;
  w: number;
  h: number;
  minW: number;
  minH: number;
  maxW?: number;
  maxH?: number;
  locked: boolean;
};
```

锁定状态属于布局，不写入 `PluginInstance.config`。`PluginInstance.lastLayout` 继续保存完整 `LayoutItem`，因此隐藏和恢复插件时自然保留锁定状态。

### 6.2 旧状态迁移

`decodeAppState` 必须把原始 JSON 解码为规范化状态：

- `locked` 缺失：按旧状态处理并补为 `true`。
- `locked` 为布尔值：保留原值。
- `locked` 存在但不是布尔值：状态文件结构无效，沿用现有加载错误保护，不覆盖原文件。
- 上述规则同时应用于 `state.layout[]` 与每个 `pluginInstance.lastLayout`。

不增加独立 schema version。字段缺失迁移已经足以区分 Change 0003 旧数据与 Change 0004 数据，增加版本号不会消除额外复杂度。

### 6.3 新建、恢复与重置

- `createLayoutItem` 为真正新建的插件写入 `locked: false`。
- 恢复隐藏插件时优先复用 `lastLayout` 的锁定状态。
- 如果隐藏插件的旧 `lastLayout` 尺寸无效，需要创建回退布局，则保留已解码的锁定状态；没有可用历史值时按旧实例锁定处理。
- 底层 `resetLayout` 能力继续保留。它重置位置和尺寸，但保留每张可见卡片当前的锁定状态。
- `isSameLayout`、克隆、布局更新和最后布局同步都必须包含 `locked`。

### 6.4 保存时机与并发

- 移动结束、缩放结束和锁定切换后保存完整最新状态。
- 继续使用现有串行保存队列，不为锁定状态建立第二套持久化通道。
- 快速连续操作时，后一次保存必须等待前一次完成，并最终落盘最新状态。

### 6.5 原生提醒运行时状态

不修改持久化的 `HealthReminderRule` 或 `AppState` schema。Rust 使用与现有规则字段一一对应的序列化结构，并在内存中维护：

```text
HealthReminderRuntimeSnapshot
  version: u64
  rules: HealthReminderRule[]
  notificationsSentDelta: u64
  notificationFailuresDelta: u64
  runtimeError: string | null
```

- `version` 由当前页面实例从 1 开始，在每次规则集合发生产品级变化时递增，并随完整规则数组同步给 Rust。它是防止旧快照回写的匹配令牌，不是持久化 schema version；Rust 接受任意新同步值，不按数值大小拒绝页面重载后的新会话。
- Rust 更新上次与下次触发时间时保留当前 `version`；旧版本快照不得覆盖前端的新规则集合。
- 两个诊断字段是自上次成功读取快照以来的增量。读取命令在同一把 Rust 互斥锁内返回并清零增量，避免前端轮询重复计数。
- `runtimeError` 是进程内状态，不写入 `AppState`；后续发送成功或显式清除后变为 `null`。
- 应用在隐藏状态直接退出时，尚未被前端取回的运行时触发时间与诊断增量允许丢失。规则配置仍已持久化；下次启动按“错过提醒不补发”重算，因此不得产生补发或重复通知。

## 7. 工作台交互

### 7.1 网格行为

- 移除 `editingLayout` 全局状态及所有依赖分支。
- `react-grid-layout` 的每个 item 根据 `locked` 映射 `static`；锁定 item 不能拖动或缩放。
- 从网格布局转换回 `LayoutItem` 时，把 `static` 明确映射回 `locked`，不得把网格库字段直接散入持久化模型。
- 未锁定卡片继续使用现有网格位置碰撞和压缩行为。
- 只有未锁定卡片渲染并启用 resize handle。

### 7.2 拖动热区

- 标题栏中除图标按钮外的区域标记为唯一拖动热区。
- 未锁定时该区域使用 `cursor: grab`，拖动中使用 `cursor: grabbing`。
- 锁定时该区域使用常规光标。
- 标题栏按钮、插件内容区、`input`、`textarea`、`select`、文件选择和结果输出均不是拖动热区。
- 通用 `draggableCancel` 仍覆盖所有交互控件，作为事件隔离的第二道保护。

### 7.3 锁定反馈

- 标题栏锁定按钮位于垃圾桶按钮之前。
- 锁定状态使用闭合锁图标，按钮名称为“解锁 <插件名>”；解锁状态使用打开锁图标，按钮名称为“锁定 <插件名>”。
- 对锁定标题栏记录一次指针手势。指针移动距离达到 4 CSS px 时视为拖动尝试。
- 每次手势最多触发一次反馈：锁图标高亮并闪烁两次，总时长控制在约 600 ms 内。
- 卡片本身不位移、不抖动，不播放声音或 Toast。
- 新手势开始时可以重新触发；同一手势的连续移动不得叠加动画。

### 7.4 卡片操作和顶层入口

- 卡片标题栏只保留锁定/解锁和垃圾桶两个操作。
- 删除省略号菜单及其“插件配置”占位。
- 点击垃圾桶立即调用现有“从工作台移除”状态变换，不确认、不提示。
- 删除顶部“编辑布局”与“设置”按钮。
- 删除整个右下角快速入口。
- 停用并移除 `Command+E` 与 `Command+,` 处理。
- 保留顶部插件库按钮、插件库快捷键、`Command+1` 工作台聚焦和插件库恢复能力。
- `SettingsDialog` 及底层设置代码不删除，但 `WorkbenchPage` 不再挂载入口。

### 7.5 图标一致性

继续使用现有 `lucide-react`，不新增依赖：

- 编辑：`Pencil`。
- 删除和从工作台移除：`Trash2`。
- 锁定/解锁：`Lock` / `Unlock`。
- 关闭等已有语义继续复用现有图标。

纯图标按钮必须同时提供 `aria-label` 与 `title`。新增提醒、格式化、压缩、选择图片等主操作继续使用文字按钮。

## 8. 健康提醒插件

### 8.1 紧凑布局

- 内容区第一行是顶部工具行：左侧摘要，右侧“新增提醒”。
- 删除“提醒规则”标题和当前两块独立概览区域。
- 有下一条提醒时，摘要包含启用数量与格式化后的本地日期时间；无下一条时显示 `0 条已启用 · 暂无下一条`。
- 新增或编辑表单位于顶部工具行和列表之间。
- 每条规则第一行展示标题、文案、模式、计划值和启用状态。
- 第二行左侧展示下次触发时间，右侧展示 `Pencil` 与 `Trash2`。
- 删除图标立即删除规则，不保留 `pendingDeleteRuleId`，不显示确认或保留按钮。

### 8.2 通知权限界面状态

健康提醒组件必须区分：

- `loading`：读取中，不渲染误导性的已授权或未授权结论。
- `granted`：不显示权限警告。
- `prompt`：显示“通知权限尚未开启”和“开启通知”按钮。
- `denied`：显示“通知权限不可用”和“系统设置 → 通知”指引，名称使用“花生桌面”。
- `error`：显示“无法读取通知权限，请重试”。

权限查询 Promise 必须捕获异常，不能让状态永久停留在无提示的 `null`。授权请求仍只能由用户点击触发，不在页面加载、后台检查或规则到期时自动弹出系统授权框。

最终 capability 只保留前端仍会调用的通知权限：

- `notification:allow-is-permission-granted`
- `notification:allow-request-permission`

页面到期发送迁移到 Rust 后，删除不再需要的 `notification:allow-notify`，避免保留无调用方的前端发送权限。

### 8.3 通知发送失败

- Rust 调度器捕获原生通知发送异常后，增加失败诊断增量并计算下一次触发，避免重复发送同一个已到期时间。
- 失败信息写入原生运行时快照；前端恢复运行并读取快照后，把它作为非持久化错误传给健康提醒插件显示。
- 任意后续原生通知成功时，Rust 清除运行时错误。权限状态重新读取为 `granted` 时，前端调用原生清除命令并同步清除当前界面错误。
- 运行时错误不写入 `AppState`，因为它描述的是当前系统环境而不是产品配置。

### 8.4 原生根因诊断门禁

在修改通知实现前，实施计划必须先对当前打包 `.app` 记录以下边界证据：

1. 规则保存后的 `nextTriggerAt`。
2. 轮询是否识别到 due rule。
3. `window.Notification.permission` 与插件权限查询结果。
4. `sendNotification` 是否执行或抛错。
5. macOS 是否出现应用通知条目。

诊断已在 2026-07-11 完成，证据记录在当前 change 的部分验收 review：

- 真实状态文件中的 1 分钟规则持续重排，成功计数累计但用户没有看到通知。
- `@tauri-apps/plugin-notification@2.3.3` 的前端发送路径没有把异步 IPC 拒绝传播给调用方；原 capability 缺少 `notification:allow-notify`。本次已补齐最小发送权限并增加可见发送错误。
- 打包 `.app` 被遮挡或隐藏后，WebKit 进入 `Background` 和 `Suspended`，页面计时器与状态推进停止。
- 因此失败边界同时包含已修复的 capability 问题和仍未解决的 WebView 生命周期问题。

该假设必须用一次最小变量测试确认：

- 如果失败边界是 capability，修改为官方支持且满足最小权限原则的配置，并重新验证。
- 如果失败边界是权限状态解析，修复状态来源与异常处理，不同时修改调度器。
- 如果失败边界是通知构造或发送，修复平台桥接，不同时迁移计时架构。
- 如果前台成功而最小化或隐藏失败，并且证据证明 WebView 计时器暂停，则停止实施并先修订本 spec；不得未经设计直接引入 Rust 调度器。

上述停止条件已经触发。用户随后批准“应用进程内 Rust 调度器”方案及“睡眠错过不补发”分支，本次修订完成后方可继续实现。

### 8.5 原生调度器边界

在 `apps/desktop/src-tauri/src/health_scheduler.rs` 创建单一用途的进程内调度器：

- Tauri `setup` 阶段在通知插件初始化后启动一个 Rust 线程，并把命令发送端和共享运行时快照注册为 managed state。
- 调度线程持有 `AppHandle`、当前 `version`、完整健康提醒规则副本、上次检查时间、诊断增量和运行时错误。
- 使用标准库 channel 接收规则替换和错误清除命令；不引入 Tokio 调度层、数据库、系统 daemon 或第二个后台进程。
- 应用进程结束时线程随进程结束，不安排退出后仍有效的系统通知。
- 桌面通知只从 Rust 调度线程调用 `tauri_plugin_notification::NotificationExt` 的即时 `builder().title().body().show()`；前端不得再调用 `sendNotification` 发送到期提醒。

调度线程每秒检查一次。每次循环先处理已经到达的规则替换命令，再检查 due rule，确保已确认的最新规则优先于旧调度结果。同步 command 等待调度线程确认的上限为 2 秒；超时返回错误，前端进入可见失败与重试流程。

### 8.6 规则同步与平台接口

`PlatformBridge` 移除仅供旧页面调度使用的 `sendDesktopNotification`，增加：

```ts
type HealthReminderRuntimeSnapshot = {
  version: number;
  rules: HealthReminderRule[];
  notificationsSentDelta: number;
  notificationFailuresDelta: number;
  runtimeError: string | null;
};

interface PlatformBridge {
  syncHealthReminderRules(version: number, rules: HealthReminderRule[]): Promise<void>;
  takeHealthReminderRuntimeSnapshot(): Promise<HealthReminderRuntimeSnapshot>;
  clearHealthReminderRuntimeError(): Promise<void>;
}
```

对应 Tauri commands：

- `sync_health_reminder_rules(version, rules_json)`：完整解析并校验规则后，把替换命令发送给调度线程；只有调度线程确认采用新版本后命令才成功返回。解析、校验、channel 或确认超时都返回错误，且不得替换上一个可用调度。
- `take_health_reminder_runtime_snapshot()`：在互斥锁内克隆当前版本、规则和错误，取出并清零两个诊断增量。
- `clear_health_reminder_runtime_error()`：清除 Rust 快照中的旧发送错误，不修改规则或诊断。

前端行为：

1. 加载并完成错过提醒重排后，把本地版本递增并同步完整规则。
2. 创建、编辑、启用、停用或删除规则时，在更新 React 状态并进入现有保存队列的同一操作中，先同步递增本地 `version`，再异步发送完整新规则；原生同步不得阻塞本地保存。同步失败时保留用户编辑和本地保存，但展示“提醒调度同步失败”。
3. 布局、锁定或其他非健康规则保存不得重建原生调度版本。
4. 页面可运行时每 5 秒读取一次原生快照；`visibilitychange` 回到可见状态时立即读取一次。使用 running guard，禁止并发读取导致诊断增量竞争。
5. 快照 `version` 等于前端当前版本时，按规则 ID 合并 `lastTriggeredAt` 和 `nextTriggerAt`；版本不等时忽略规则运行时字段，并重新同步前端最新规则。初始规则同步成功前不得启动快照轮询。
6. 两个诊断增量无论规则版本是否一致都只应用一次；快照错误更新非持久化界面错误。
7. 合并原生运行时字段后通过现有串行保存队列写回 `app-state.json`，但不得把这次合并再次当作规则定义变化同步给 Rust。

初始或后续同步失败时，页面可运行期间每 5 秒重试同步当前最新版本；`visibilitychange` 回到可见状态时立即重试一次。同步成功后停止重试并恢复快照轮询。所有重试始终发送当前 `appStateRef` 中的最新规则，不保留失败请求的旧数组。

### 8.7 到期、睡眠与时间计算

- 启用且 `nextTriggerAt <= now` 的规则在正常连续检查中到期；同一轮中的多条规则逐条尝试发送，各自记录成功或失败。
- 每次尝试后都设置 `lastTriggeredAt = now`，并以 `now` 为基准计算下一次时间；发送失败也前移调度，不能在下一秒重复同一个到期点。
- 间隔规则的下一次时间是 `now + intervalMinutes`。
- 固定时间规则按 macOS 当前本地时区计算严格晚于 `now` 的下一次本地日期时间；必须覆盖跨日，并为夏令时不存在或重复的本地时间选择下一个有效未来时间，不得产生过去时间或 panic。
- 调度线程保存上次 UTC 检查时间。两次检查间隔超过 10 秒视为进程暂停或系统睡眠恢复；本轮不发送任何已过期规则，只把它们的下一次时间基于当前时间重算到未来。
- 无效或禁用规则不发送。同步入口拒绝无法解析的时间、非正数间隔或缺少对应计划值的规则，保留上一个有效调度并返回可见错误。

### 8.8 防重复与退出语义

- 删除 `WorkbenchPage` 当前 `setInterval` 到期检查、`lastHealthCheckAtRef` 和直接发送循环，Rust 是唯一到期调度所有者。
- 每次规则定义变化时，前端同步递增的整体 `version`。旧版本快照不能覆盖新规则，也不能恢复已经删除的规则。
- 调度线程串行处理规则替换和到期检查；`sync_health_reminder_rules` 只有在新规则已生效后返回。已经进入原生 `show()` 的单次发送不能撤销，但其旧版本结果不得产生后续调度或覆盖新版本。
- 窗口最小化、隐藏或 WebView 挂起不影响 Rust 线程；完全退出应用进程立即终止线程，未到期提醒不再触发。
- 隐藏状态直接退出时不强制写入运行时快照。重启加载旧的 `nextTriggerAt` 后，现有 `rescheduleMissedRules` 必须跳过错过时间并同步未来时间，避免补发和重复。

## 9. JSON 工具

### 9.1 转换和复制顺序

格式化或压缩处理遵循固定顺序：

1. 同步解析和转换输入。
2. 转换失败：保留旧输出，显示行内解析错误，结束流程。
3. 转换成功：立即写入新输出并清除解析错误。
4. 异步写入剪贴板。
5. 复制成功：显示对应成功 Toast。
6. 复制失败：保留新输出，显示“已生成输出，但复制失败”。

删除“复制输出”按钮。输出 `textarea` 继续只读并允许原生文字选择与 `Command+A`。

### 9.2 插件内 Toast

- Toast 状态保留在 `JsonToolsPlugin` 内，不复用 Workbench 全局 Toast。
- Toast 定位在插件内容区右上角，采用绝对定位，不参与布局计算。
- 成功 Toast 约 2 秒消失，复制失败 Toast 约 3 秒消失。
- 每次新操作清除旧计时器，只保留最新 Toast。
- 为异步剪贴板操作分配递增序号；较早操作晚返回时，不得覆盖较新的 Toast。
- 组件卸载时清理计时器，避免卸载后更新状态。

## 10. 二维码生成器

### 10.1 文件选择

- 原生 file input 视觉隐藏，由文字按钮“选择图片”触发。
- file input 可以在处理后清空，以支持再次选择同名文件；可见来源名称由 React 状态维护，因此不得重新出现 “No file Selected”。
- 本地选择显示真实文件名，剪贴板图片显示“剪贴板图片”。
- 两种来源都进入现有图片读取、预览和 `jsQR` 解码流程。

### 10.2 剪贴板粘贴

- 解码模式下，在二维码插件根节点处理冒泡的 `paste` 事件。
- 只有焦点位于当前二维码插件内时，该组件才处理事件。
- 从 `ClipboardEvent.clipboardData` 中读取第一个图片文件，不通过 Tauri 主动读取系统剪贴板，因此不新增 `clipboard:read` capability。
- 剪贴板没有图片时立即返回，不 `preventDefault`、不清空状态、不显示提示。
- 找到图片时阻止默认行为并进入统一解码流程。

### 10.3 状态替换与错误

- 每次收到新的图片 payload 后使旧异步任务失效，沿用并完善现有序号保护。
- PNG/JPEG 图片开始处理时，清除旧来源、预览、结果和错误；读取成功后展示新来源和预览。
- 图片无法读取或未识别到二维码时，清除旧解码字符串并显示本次错误，不得让用户误以为旧结果属于新图片。
- 不支持的图片类型显示现有格式错误，并清除旧结果。
- 删除“复制解码字符串”按钮；解码结果保留只读 `textarea`，支持原生框选、`Command+A` 和系统复制。
- 生成模式与“复制源字符串”保持不变。

## 11. 品牌、窗口与图标

### 11.1 可见名称

- Tauri `productName` 改为“花生桌面”，使构建产物为 `花生桌面.app`。
- 主窗口标题改为“花生桌面”。
- 工作台页标题从 Personal Work Console 改为“花生桌面”。
- 所有通知权限指引、测试和用户可见文案同步使用“花生桌面”。

### 11.2 数据连续性

- Tauri identifier 继续使用 `com.personalworkconsole.desktop`。
- Rust 继续通过 `app_data_dir()` 读写 `app-state.json`，不更改文件名或主动迁移目录。
- 构建后必须用已有状态文件验证新版本可以读取旧数据。

### 11.3 窗口与图标

- Tauri 主窗口默认宽高改为 `1500×1000`。
- 不设置新的最小宽高。
- 以归档的皇冠花生概念稿为源生成现有 Tauri 配置需要的 PNG、ICNS 和 ICO 资产。
- 正式图标必须移除水印和无效留白，保持花生主体、简洁表情、小皇冠、强轮廓和少量扁平色。
- 至少检查 16、32、128 和 256 px 视觉结果，主体不能糊成圆形或让皇冠脱离花生。

## 12. 2026-07-12 验收修复规范

本节是本地安装验收后新增的收口前修复范围。它覆盖用户 2026-07-12 提出的 7 个问题，不新开 change，不扩大 MVP 边界。

### 12.1 二维码系统剪贴板图片读取

现有 `QrCodePlugin` 的 `onPaste` 只能处理浏览器事件中包含 `clipboardData.items` 的图片。真实 `.app` 中该路径不可靠，因此需要新增平台桥接能力：

```ts
export type ClipboardImageData = {
  rgba: Uint8Array;
  width: number;
  height: number;
};

export interface PlatformBridge {
  readClipboardImage(): Promise<ClipboardImageData | null>;
}
```

实现要求：

- `createTauriPlatformBridge().readClipboardImage()` 使用 `@tauri-apps/plugin-clipboard-manager` 的 `readImage()`。
- 读取成功后返回 `rgba()` 与 `size()`；读取失败按“剪贴板无图片”处理并返回 `null`，不在二维码插件中展示提示。
- `apps/desktop/src-tauri/capabilities/default.json` 增加 `clipboard-manager:allow-read-image`，保留已有 `clipboard-manager:allow-write-text`。
- `QrCodePlugin` 保留现有文件选择、拖拽和浏览器 paste 图片路径，并新增 `Command+V` 系统剪贴板兜底路径。
- 解码模式下，用户按 `Command+V` 时先检查浏览器 paste 事件是否已经提供图片；若没有图片，再调用 `platform.readClipboardImage()`。
- 读取到系统剪贴板图片后，从 RGBA 和尺寸构造 `ImageData`，并用 canvas 生成 PNG data URL 作为预览，来源名称固定为“剪贴板图片”。
- 剪贴板无图片时不阻止默认行为，不改变当前来源、预览、解码结果或错误状态，不展示任何提示。
- 有图片但未识别到二维码时，复用现有“未识别到二维码”等解码错误展示。

### 12.2 前台聚焦提醒可见

原生调度器仍是唯一到期检查所有者。为了避免 macOS 前台应用不展示系统横幅导致用户看不到提醒，需要把“前台可见提醒”和“后台系统通知”分流：

```ts
export type HealthReminderForegroundAlert = {
  ruleId: string;
  title: string;
  message: string;
  triggeredAt: string;
};

export type HealthReminderRuntimeSnapshot = {
  version: number;
  rules: HealthReminderRule[];
  notificationsSentDelta: number;
  notificationFailuresDelta: number;
  foregroundAlerts: HealthReminderForegroundAlert[];
  runtimeError: string | null;
};

export interface PlatformBridge {
  syncHealthReminderWindowState(foregroundVisible: boolean): Promise<void>;
}
```

Rust 运行时新增进程内字段：

- `foregroundVisible: bool`：由前端在窗口可见并获得焦点时同步为 `true`，隐藏、最小化、失焦或页面不可见时同步为 `false`。
- `foregroundAlerts: HealthReminderForegroundAlert[]`：前台可见时到期的提醒事件，读取快照时原子返回并清空。

调度行为：

- 到期规则无论前台还是后台，都只推进一次 `lastTriggeredAt` 与 `nextTriggerAt`。
- `foregroundVisible == true` 时，不调用系统通知；把提醒标题、文案、规则 ID 和触发时间加入 `foregroundAlerts`，等待前端读取后展示应用内提醒。
- `foregroundVisible == false` 时，继续调用系统通知。
- 系统通知发送成功增加 `notificationsSentDelta`；前台应用内提醒也增加同一个成功诊断增量，因为对用户而言已经成功提醒。
- 前台应用内提醒不写入持久化状态，不创建系统预约通知。
- 同一条规则同一计划时间不得同时产生系统通知和应用内提醒。

前端行为：

- `WorkbenchPage` 在 `visibilitychange`、`focus`、`blur`、启动和卸载时同步 `foregroundVisible`。
- 当前页面可见且聚焦时，轮询原生快照的间隔改为 1 秒，以降低前台应用内提醒延迟；页面隐藏或被系统挂起时不依赖该轮询。
- `applyHealthRuntimeSnapshot` 处理 `foregroundAlerts`，在工作台内展示应用级健康提醒 Toast 或横幅，内容至少包含提醒标题和文案。
- 前台提醒提示自动消失，不写入 `AppState`，不影响健康提醒规则编辑状态。

### 12.3 插件库用户状态简化

内部 `DrawerStatus` 可继续保留 `hidden`，但 UI 不再暴露“已隐藏”“恢复”“可恢复”：

- 插件库只渲染两个区块：“可添加”和“已添加”。
- `status === "not-added"` 和 `status === "hidden"` 的插件都进入“可添加”。
- `status === "hidden"` 的插件按钮文案仍显示“添加”，点击时调用现有 `onRestore(pluginId)`。
- `status === "not-added"` 的插件按钮文案显示“添加”，点击时调用 `onAdd(pluginId)`。
- `status === "visible"` 的插件进入“已添加”，按钮显示“已添加”并禁用。
- 不渲染“已隐藏”“恢复”“没有已隐藏插件”等文案。

### 12.4 卡片标题栏与健康提醒视觉清理

- 顶部应用标题区域删除副文案“本地工作台 · macOS”。
- 健康提醒卡片标题栏不再展示下一条提醒摘要；标题栏副文案可以为空或展示非重复的静态说明，但不得包含下一条时间和提醒标题。
- 健康提醒内容区保留唯一的启用数量与下一条提醒摘要。
- 删除“新增提醒”下方重复分隔线。最终视觉只能保留一个必要分隔，不能出现双横线。

### 12.5 解锁图标与图标来源规则

- 锁定状态继续使用闭合锁。
- 解锁状态必须使用“锁梁完全打开”的图标语义。若现有 `lucide-react` 的 `Unlock` 表达不够明显，可以在本项目中新增一个小型内联 SVG 组件 `UnlockedIcon`，只服务这一处语义。
- 新图标继续提供 `aria-hidden`，按钮本身继续提供 `aria-label` 和 `title`。
- 后续图标设计参考 iconfont 的清晰线性图标风格，但不得直接复制未授权第三方 SVG 或下载资源。

### 12.6 通知图标刷新

- 确认 `apps/desktop/src-tauri/icons/icon.icns` 与 PNG 图标均为最新花生图标。
- `tauri.conf.json` 的 app version 从 `0.1.0` 提升到 `0.1.1`，促使 macOS 识别新安装包元数据；如 `apps/desktop/package.json` 存在对应版本，也同步到 `0.1.1`。
- 本地安装验收时，用 `ditto` 覆盖 `/Applications/花生桌面.app` 后，执行 LaunchServices 重新注册：

```bash
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f /Applications/花生桌面.app
touch /Applications/花生桌面.app
```

- 真实验收记录中必须写入 `Info.plist` 的 `CFBundleIconFile`、`CFBundleVersion` 或 `CFBundleShortVersionString`，以及通知中图标是否已经更新。

### 12.7 验收修复测试要求

- 二维码插件测试覆盖：浏览器 paste 图片、系统剪贴板图片兜底、剪贴板无图片不变、文件选择仍可用。
- 平台桥接测试覆盖：`readClipboardImage()` 成功返回 RGBA/尺寸，失败返回 `null`。
- 工作台测试覆盖：副文案消失、健康标题栏不再显示下一条提醒、前台 `foregroundAlerts` 生成应用内提醒、插件库不再渲染已隐藏区块。
- Rust 测试覆盖：`foregroundVisible == true` 时不调用系统通知但产生 `foregroundAlerts`；`foregroundVisible == false` 时调用系统通知；读取快照只消费一次前台提醒事件。
- 构建后的 `.app` 必须重新安装到 `/Applications/花生桌面.app`，并由用户或人工验收确认二维码粘贴、前台提醒和通知图标。

## 13. 预计文件影响

### 13.1 协议与状态

- `packages/plugin-contract/src/index.ts`
- `packages/plugin-contract/src/index.test.ts`
- `packages/storage/src/index.ts`
- `packages/storage/src/index.test.ts`
- `packages/workbench-core/src/index.ts`
- `packages/workbench-core/src/index.test.ts`

### 13.2 桌面应用

- `apps/desktop/src/workbench/WorkbenchPage.tsx`
- `apps/desktop/src/workbench/WorkbenchPage.test.tsx`
- `apps/desktop/src/plugins/health/HealthReminderPlugin.tsx`
- `apps/desktop/src/plugins/health/HealthReminderPlugin.test.tsx`
- `apps/desktop/src/plugins/json/JsonToolsPlugin.tsx`
- `apps/desktop/src/plugins/json/JsonToolsPlugin.test.tsx`
- `apps/desktop/src/plugins/qr/QrCodePlugin.tsx`
- `apps/desktop/src/plugins/qr/QrCodePlugin.test.tsx`
- `apps/desktop/src/app/platform.ts`
- `apps/desktop/src/app/platform.test.ts`
- `apps/desktop/src/app/app.css`

### 13.3 Tauri 与品牌

- `apps/desktop/src-tauri/Cargo.toml`
- `apps/desktop/src-tauri/Cargo.lock`
- `apps/desktop/src-tauri/src/health_scheduler.rs`
- `apps/desktop/src-tauri/src/lib.rs`
- `apps/desktop/src-tauri/tauri.conf.json`
- `apps/desktop/src-tauri/capabilities/default.json`
- `apps/desktop/src-tauri/icons/*`

原生调度只允许增加当前 Rust 模块直接需要的 `serde`、`serde_json` 和 `chrono`；不得引入新的异步运行时、数据库或调度框架。不应修改 `prototypes/`。

## 14. 自动化验证计划

### 14.1 协议、存储与核心

- `LayoutItem.locked` 类型和构造测试。
- 缺失 `locked` 的旧 layout 与 `lastLayout` 解码为 `true`。
- 合法布尔值保留，非法类型拒绝。
- 新插件默认解锁，旧插件恢复保留锁定状态。
- 移除、恢复、移动、缩放、锁定和 reset 行为同步 `layout` 与 `lastLayout`。
- `isSameLayout` 检测锁定状态变化。

### 14.2 工作台与插件

- 每个网格 item 的 `static` 与 `locked` 一致。
- 锁定卡片没有 resize，未锁定卡片可以移动和缩放。
- 只有标题栏热区可以拖动，锁定拖动尝试只触发两次图标闪烁。
- 已删除入口、快捷键和菜单不再渲染或响应。
- 图标按钮有正确名称、title 和键盘行为。
- 健康提醒、JSON Toast 和二维码粘贴覆盖产品验收中的全部分支。
- 二维码系统剪贴板图片读取、剪贴板无图片不变、前台健康提醒应用内 Toast 覆盖 2026-07-12 验收修复分支。
- 连续 JSON 操作和连续二维码图片处理不会由旧 Promise 覆盖新状态。

### 14.3 平台与配置

- 权限 `granted`、`prompt`、`denied` 与查询异常。
- 剪贴板图片读取成功和失败。
- 规则同步成功、解析/校验失败、channel 失败和版本替换。
- 原生快照只消费一次诊断增量，旧版本规则字段不覆盖前端新规则。
- 前端恢复可见时拉取快照；前台可见状态同步到 Rust；非规则状态保存不重建调度版本。
- 产品名、窗口标题、宽高和 identifier 配置断言或有针对性的配置检查。

### 14.4 Rust 调度器

- 正常连续检查中，1 分钟间隔规则只发送一次并把下一次时间推进到未来。
- 同一轮多条规则分别发送；单条失败不阻止其他规则，成功和失败增量准确。
- 发送失败仍推进下一次时间，下一轮不重复同一到期点。
- 检查间隔超过 10 秒时不发送过期规则，只重排下一次时间。
- 禁用、无下一次时间和无效规则不发送；无效同步保留上一个有效版本。
- 固定时间规则覆盖同日未来、跨日、夏令时无效/重复本地时间，不返回过去时间。
- 规则替换优先于下一轮到期检查；旧版本运行时结果不能继续调度。
- 读取快照原子取出并清零诊断增量，第二次读取不重复返回。
- 清除运行时错误不改变规则、版本或诊断增量。
- 前台可见时到期规则产生 `foregroundAlerts` 且不调用系统通知；后台时调用系统通知且不产生前台提醒事件。

## 15. 原生与构建验证计划

按顺序执行：

1. 完整前端测试。
2. TypeScript 类型检查和 Vite build。
3. workspace 包测试。
4. Rust 测试。
5. Tauri `.app` 构建。
6. 启动 `花生桌面.app`，确认旧状态加载、默认窗口和图标。
7. 真实剪贴板验证：JSON 自动复制与二维码图片粘贴，二维码图片粘贴必须覆盖真实系统剪贴板图片。
8. 真实通知验证：首次授权、前台聚焦 1 分钟应用内提醒、最小化 1 分钟系统通知、隐藏 1 分钟系统通知、状态切换不重复、完全退出不触发。
9. 睡眠验证：设置 1 分钟提醒后让 Mac 睡眠超过一个周期，唤醒时不补发，下一次时间重算到未来并在后续正常周期通知。
10. 规则并发验证：在临近到期时编辑或删除规则，确认旧版本结果不覆盖新规则、不恢复删除项，后续只按最新规则触发。
11. 通知图标验证：重新安装 `/Applications/花生桌面.app` 后，健康提醒通知展示最新花生图标。

如果真实 GUI 自动化仍受辅助访问限制，必须由人工执行并把步骤、结果和系统状态写入当前 change 的 review；不能用 mock 测试替代，也不能把 change 标记完成。

## 16. 对抗性审查清单

- 旧状态缺少 `locked` 是否会被拒绝或误判为解锁？
- 网格返回 layout 时是否丢失 `locked`？
- 隐藏插件恢复时是否被错误当成新插件？
- 锁定卡片是否会因相邻卡片移动或网格压缩而改变位置？
- 标题栏按钮点击、文本选择或文件操作是否会触发拖动反馈？
- 快速连续保存是否可能落盘旧锁定状态？
- 删除卡片和删除提醒是否被错误混为同一种数据删除？
- JSON 旧复制 Promise 是否会覆盖新 Toast？
- 二维码无图片粘贴是否真的零状态变化？
- 品牌更名是否改变 identifier 或数据目录？
- 通知权限失败是否仍可能只增加隐藏计数？
- 最小化或隐藏时未通知，是否被错误归因于权限而忽略计时器证据？
- 页面计时器是否仍残留并与 Rust 调度器产生双重通知？
- 原生快照读取是否会重复累计诊断，或用旧版本覆盖刚编辑/删除的规则？
- 睡眠恢复是否错误补发过期提醒，或重排到仍在过去的时间？
- 应用完全退出后是否仍存在系统预约通知或独立后台线程？
- 前台聚焦时是否因为只发送系统通知而对用户不可见？
- 前台应用内提醒与系统通知是否可能同一计划时间重复打扰？
- 二维码系统剪贴板读取失败是否错误清空已有解码结果？
- 插件库去掉“可恢复”后，是否仍保留隐藏插件的原布局和配置？
- 通知图标是否被 macOS 旧 bundle 缓存继续污染？

## 17. 实施门禁

- 原生提醒调度修订获得用户书面复核前不得继续编写该部分产品代码。
- 复核后使用 `superpowers:writing-plans` 更新 `../plans/` 中的现有分阶段实施计划，不另建平行计划。
- 第 8.4 节诊断门禁已完成；后续实现必须严格采用第 8.5–8.8 节批准边界。
- 2026-07-12 验收修复增量已获用户确认；后续实现必须严格采用第 12 节批准边界。
- 实施完成后必须在 `../reviews/` 记录自动化、构建、真实 `.app` 验收和剩余风险。
- 收口时同步当前 change README、`docs/README.md` 的需求参考链路以及根 `AGENTS.md` 的当前增量 PRD 和 spec 路由。

## 18. 2026-07-12 第二轮验收修复技术规格

### 18.1 问题与证据

- 二维码入口仍写“拖入”，但拖入未通过真实 `.app` 验收；本轮只删除该承诺。
- 前台提醒 DOM 已包含标题和文案，截图中的两个“2”就是测试规则内容。故障来自 `.toast` 没有宽度约束，而不是调度器重复触发。
- 源码 `apps/desktop/src-tauri/icons/icon.icns` 与 `/Applications/花生桌面.app/Contents/Resources/icon.icns` 的 SHA-256 一致；旧通知图标来自 macOS 对不变 bundle identifier 与不变图标资源名的缓存。
- 当前粘贴逻辑只在 `clipboardData.items` 没有图片项时调用 `PlatformBridge.readClipboardImage()`；macOS 常见 TIFF 图片项会先进入只接受 PNG/JPEG 的文件路径并失败。

### 18.2 范围与非目标

范围：二维码入口文案、解码区域焦点、粘贴数据源优先级、前台 Toast 视觉约束、版本化 bundle 图标资源和版本 `0.1.2`。

非目标：不新增拖拽验收，不更换 bundle identifier，不清空用户数据或通知权限，不新增剪贴板依赖，不修改 Rust 提醒调度语义，不增加通知队列、动画或历史记录。

### 18.3 二维码粘贴数据流

解码模式的上传区域使用 `tabIndex={0}`，使用户点击非交互区域后可以把焦点留在插件内；按钮和隐藏 file input 保持原行为。粘贴事件继续在插件根元素统一接收冒泡事件，不增加全局监听器。

真实 `.app` 复验确认：上传区获得焦点后由辅助功能发送 `Command+V`，WebView 没有可靠派发 `paste` 事件，界面保持旧结果。故键盘快捷键不能继续只依赖 `onPaste`。

`Command+V` 按以下顺序处理：

1. 插件根元素接收冒泡的 `keydown`；仅在解码模式、`metaKey === true` 且按键为 `v` 时处理。
2. 阻止默认行为并调用 `platform.readClipboardImage()`；有图片时完成 RGBA 预览和解码，无图片时保持当前状态不变。
3. 因快捷键默认行为已被阻止，同一次按键不再进入第二次浏览器 paste 处理，避免重复解码。

菜单粘贴或浏览器直接派发的 `paste` 事件按以下顺序处理：

1. 非解码模式立即返回。
2. 调用 `platform.readClipboardImage()`。
3. 返回 RGBA 数据时，构造 `ImageData`、生成预览并调用现有 `finishDecode`，来源名固定为“剪贴板图片”；浏览器文件项不再重复处理。
4. 系统剪贴板返回 `null` 时，从 `clipboardData.items` 中查找 PNG/JPEG 图片文件并调用现有 `processDecodeFile`。
5. 只有确认存在可处理图片时才阻止默认粘贴；系统和浏览器路径都无图片时不改预览、结果、错误或 pending 状态。

浏览器事件中的 `image/tiff` 或其他非 PNG/JPEG 图片项不能直接进入 `processDecodeFile`，避免错误提示抢先阻断系统剪贴板路径。`onKeyDown` 与 `onPaste` 复用同一个 `processClipboardImageFallback`，`PlatformBridge` 接口保持不变，不新增第二套原生命令。

### 18.4 前台提醒 Toast

保留单条 `healthForegroundAlert` 状态和 4.5 秒自动清除逻辑。DOM 调整为三层信息：上下文“健康提醒”、规则标题、提醒文案。CSS 要求：

- 宽度使用 `clamp(280px, 28vw, 360px)`，同时设置 `max-width: calc(100vw - 48px)`。
- 文本允许换行并使用 `overflow-wrap: anywhere`，短内容不收缩为窄条，长内容不撑出窗口。
- 继续复用 `.toast` 的 fixed 右上定位、层级、背景和阴影，不新增动画库。

### 18.5 版本化 bundle 图标

在 `apps/desktop/src-tauri/Info.plist` 合并覆盖：

```xml
<key>CFBundleIconFile</key>
<string>peanut-desktop-v2.icns</string>
```

`tauri.conf.json`：

- `version` 更新为 `0.1.2`。
- `bundle.resources` 将 `icons/icon.icns` 额外复制为 `peanut-desktop-v2.icns`。
- `bundle.macOS.infoPlist` 指向 `Info.plist`。
- `identifier` 保持 `com.personalworkconsole.desktop`。

同步 `apps/desktop/package.json` 与 `package-lock.json` 中桌面应用版本为 `0.1.2`。构建产物必须同时满足：`CFBundleIconFile=peanut-desktop-v2.icns`、对应资源存在且哈希与源码 `icon.icns` 一致、bundle identifier 未改变。

### 18.6 测试与验收

- 二维码测试先覆盖 `image/tiff` 浏览器项存在时仍调用系统剪贴板并成功解码，再实现数据源优先级。
- 二维码测试覆盖上传区获得焦点、入口文案不含“拖入”、系统无图片时回退浏览器 PNG 文件、两条路径都无图片时状态不变。
- 二维码测试覆盖解码区域聚焦后 `Command+V` 直接读取系统图片；生成模式或非 `Command+V` 按键不触发读取。
- 工作台测试覆盖“健康提醒”上下文、标题和文案；CSS 静态断言或构建产物检查覆盖稳定宽度规则。
- 配置检查覆盖版本、identifier、Info.plist 覆盖项和版本化资源映射。
- 完整前端测试、workspace 包测试、TypeScript `--noEmit`、Vite build、Rust 测试、`cargo check` 和 Tauri app build 必须全部通过。
- 覆盖安装 `/Applications/花生桌面.app`，执行 LaunchServices 注册并启动；最终二维码真实系统剪贴板图片、前台 Toast 和后台通知图标由用户验收。

### 18.7 自审结论

- 无 `TBD`、`TODO` 或待实施者自行选择的业务分支。
- 与第 12 节一致：系统剪贴板无图片仍保持静默；前台应用内提醒与后台系统通知仍互斥。
- 未扩大到拖拽修复、通知架构重写或 bundle identifier 迁移。
- 预计改动仅覆盖当前问题直接涉及的插件、工作台样式、bundle 配置、版本文件和验收文档。

## 19. 2026-07-12 第三轮验收修复技术规格

### 19.1 问题与证据

- 健康提醒卡片标题栏副标题仍展示动态启用数量。用户要求固定为“支持定时、间隔提醒”，因为插件内容区已经展示启用数量和下一条触发时间。
- 健康提醒内容区顶部工具行高度仍偏松，尤其“新增提醒”按钮所在行占用过多纵向空间。
- `0.1.2` 已把 bundle 图标资源名改为 `peanut-desktop-v2.icns`，但用户在非聚焦状态下看到的 macOS 系统通知图标仍是旧图标。证据说明单纯修改 `CFBundleIconFile` 和重装 `.app` 仍不足以绕开 macOS 的 bundle 图标缓存。
- 本地依赖源码显示：Tauri `NotificationBuilder.icon()` 在桌面端传给 `notify-rust`，而 `notify-rust` 在 macOS 上把图片路径映射为右侧 `content_image`，不是左侧应用图标；底层 `mac-notification-sys` 支持 `app_icon`，但 Tauri builder 没有暴露该字段。

### 19.2 范围与非目标

范围：健康提醒卡片标题栏副标题、健康提醒顶部工具行 CSS、macOS 健康提醒系统通知发送路径。

非目标：

- 不更换 bundle identifier。
- 不清空用户数据、通知权限或系统通知设置。
- 不为每条提醒单独配置不同通知图标。
- 不改变前台应用内提醒与后台系统通知的互斥调度语义。
- 不全局压缩所有 `.secondary-button` 或工作台按钮高度。
- 不新增通知队列、历史记录、动画或第二状态文件。

### 19.3 健康提醒标题栏与工具行

`WorkbenchPage` 中健康提醒卡片标题栏副标题固定为 `支持定时、间隔提醒`。该文本不读取规则数量、规则标题或下一次触发时间。健康提醒内容区的顶部工具行继续由 `HealthReminderPlugin` 根据规则状态展示 `N 条已启用 · 下一条 HH:mm` 或 `0 条已启用 · 暂无下一条`。

健康提醒工具行只在 `.health-reminder__toolbar` 作用域内压缩：

- 减少工具行底部留白。
- 将工具行内 `.secondary-button` 的最小高度降到紧凑尺寸。
- 保持按钮文字、左右结构和可点击区域可用。

### 19.4 macOS 通知图标发送路径

Rust 调度器继续是健康提醒到期检查和后台系统通知的唯一发送所有者。macOS 下，`send_notification` 不再使用 Tauri notification builder 的默认 `.show()` 路径，而是直接调用 `mac-notification-sys`：

1. 使用当前 `AppHandle` 的 `app.config().identifier` 设置通知所属应用；重复设置返回 `AlreadySet` 时视为非致命。
2. 通过 Tauri `BaseDirectory::Resource` 解析 bundle 资源目录。
3. 拼接并校验 `peanut-desktop-v2.icns` 存在。
4. 构造 `mac_notification_sys::Notification`，设置标题、正文和 `app_icon`。
5. 发送失败或图标资源缺失时返回错误，走现有运行时错误和失败诊断路径。

非 macOS 平台保留原 Tauri notification builder 路径。

### 19.5 测试与验收

- Workbench 测试必须覆盖健康提醒卡片标题栏副标题为“支持定时、间隔提醒”，且不回退为动态启用数量或下一条提醒。
- Rust 测试必须覆盖通知图标资源路径使用 `peanut-desktop-v2.icns`。
- 运行完整 `apps/desktop` 测试、TypeScript、Vite build、Rust 测试、`cargo check` 和 Tauri app build。
- 构建产物必须仍包含 `Contents/Resources/peanut-desktop-v2.icns`，`CFBundleIconFile` 仍为 `peanut-desktop-v2.icns`。
- 覆盖安装 `/Applications/花生桌面.app` 后，最小化或隐藏应用等待一次健康提醒；系统通知应展示最新花生图标。图标外观需要用户目视确认。

### 19.6 自审结论

- 无 `TBD`、`TODO` 或待实施者自行选择的业务分支。
- 通知图标修复聚焦真实根因，不通过更换 identifier 破坏用户数据和权限。
- UI 调整只作用于健康提醒，不影响 JSON、二维码或工作台全局按钮。
- 实现不改变提醒调度、前台提醒、睡眠和退出边界。

## 20. 2026-07-12 第四轮验收修复技术规格

### 20.1 问题与证据

- 用户复验后，macOS 非聚焦系统通知图标仍显示旧图标，说明第三轮只改通知发送路径仍未闭环。
- 本机证据显示，`mdfind "kMDItemCFBundleIdentifier == 'com.personalworkconsole.desktop'"` 同时返回 `/Applications/花生桌面.app` 和 `/Applications/Personal Work Console.app`。
- LaunchServices dump 中同一 identifier 下存在多条旧 `Personal Work Console` 记录，旧记录的 `CFBundleIconFile=icon.icns`，且 activity 包含 `NOTIFICATION#:com.personalworkconsole.desktop`。
- 因此当前直接根因不是健康提醒调度代码，而是同一 bundle identifier 下保留了旧品牌 app 和旧构建产物，导致 macOS 通知身份仍可能取旧图标缓存。
- 健康提醒顶部工具行第三轮只从 36px 收到 32px，视觉变化不足，用户复验认为仍未压缩。

### 20.2 范围与非目标

范围：健康提醒顶部工具行 CSS、macOS 本地安装清理流程、验收文档。

非目标：

- 不更换 bundle identifier。
- 不清空用户数据、通知权限或系统通知设置。
- 不继续修改健康提醒通知发送业务代码。
- 不全局压缩所有按钮高度。
- 不要求用户手动清理 LaunchServices 缓存。

### 20.3 健康提醒工具行

健康提醒顶部工具行必须使用明确的紧凑尺寸：

- `.health-reminder__toolbar` 设置 `min-height: 26px`，`padding-bottom: 0`。
- `.health-reminder__toolbar .secondary-button` 设置 `height: 26px`、`min-height: 26px`、`padding: 0 10px`。
- 健康提醒内容内部垂直间距从 12/10px 收紧到 8px。
- 调整只作用于健康提醒插件，不影响全局 `.secondary-button`。

### 20.4 macOS 本地安装清理

保持 Tauri identifier 为 `com.personalworkconsole.desktop`。为了在保留数据目录和通知权限身份的前提下完成品牌更名，本地安装流程必须保证同一 identifier 下只保留当前品牌 app：

1. 安装前退出当前运行的 `com.personalworkconsole.desktop` 应用。
2. 若 `/Applications/Personal Work Console.app` 存在，先注销 LaunchServices，再移动为 `Personal Work Console <timestamp>.app.disabled`；不得直接清空用户数据。保留 `.app` 后缀的废纸篓项目仍可能被 LaunchServices 识别为旧 app，因此必须去掉可识别的 `.app` bundle 后缀。
3. 删除当前仓库 release bundle 目录下残留的 `Personal Work Console.app` 旧构建产物，并注销其 LaunchServices 记录。
4. 覆盖安装 `/Applications/花生桌面.app`。
5. 对 `/Applications/花生桌面.app` 执行 LaunchServices 重新注册。
6. 重启 NotificationCenter，让通知图标缓存重新读取当前 app 身份。

### 20.5 测试与验收

- Workbench 测试必须覆盖健康提醒工具行 CSS 的 26px 紧凑约束。
- 本地安装脚本必须通过 shell 语法检查。
- 安装后必须验证：
  - `/Applications/花生桌面.app/Contents/Info.plist` 中 `CFBundleIconFile=peanut-desktop-v2.icns`。
  - `mdfind "kMDItemCFBundleIdentifier == 'com.personalworkconsole.desktop'"` 不再返回 `/Applications/Personal Work Console.app`。
  - LaunchServices dump 中 `/Applications/Personal Work Console.app` 旧记录不再作为当前安装候选出现。
  - 最小化或隐藏应用等待一次健康提醒，系统通知图标由用户目视确认。

### 20.6 自审结论

- 第三轮“只改发送路径”的假设已被本机证据修正，本轮处理 bundle 身份污染这个更底层原因。
- 不通过更换 identifier 破坏旧数据目录和已有通知权限身份。
- 安装清理只处理旧品牌 app 与构建残留，不清理系统通知权限、应用数据或用户规则。

## 21. 2026-07-12 第五轮验收修复技术规格

本节取代第 18.2、18.5、19.2、19.6、20.2、20.4、20.6 中“保持 identifier 不变 / 不更换 bundle identifier”的约束。旧约束的目标是保护数据和通知授权，但真实验收已证明它无法解决 macOS 通知左侧旧图标问题；当前实施以本节为准。

### 21.1 问题与证据

- 用户重新安装并复验后，macOS 非聚焦系统通知左侧仍显示旧图标。
- 已安装 `/Applications/花生桌面.app/Contents/Resources/peanut-desktop-v2.icns` 与源码图标哈希一致，资源不是旧图。
- 第三轮已经绕过 Tauri notification builder，macOS 下直接调用 `mac-notification-sys` 并传入 `app_icon`，但用户截图仍显示旧图标。
- Tauri 构建对以 `.app` 结尾的 bundle identifier 给出 macOS 扩展冲突警告；新 identifier 因此使用 `com.peanutdesktop.desktop`。
- 因此通知左侧 app identity icon 不是单条通知图片参数能可靠覆盖的内容，而是 macOS 对 bundle identifier 级应用通知身份的缓存或注册结果。

### 21.2 决策与范围

范围：

- Tauri bundle identifier 从 `com.personalworkconsole.desktop` 改为 `com.peanutdesktop.desktop`。
- 桌面应用版本提升为 `0.1.3`。
- 保持用户可见产品名、窗口标题和 `.app` 名称为“花生桌面”。
- 保持 `CFBundleIconFile=peanut-desktop-v2.icns`，并继续把当前花生图标作为 bundle 资源打包。
- 新 identifier 首次读取状态时，从旧 identifier 数据目录复制 `app-state.json` 到新数据目录。
- 本地安装脚本同时尝试退出旧 identifier 和新 identifier 对应的应用。

非目标：

- 不清空 macOS 通知权限数据库。
- 不删除旧 `com.personalworkconsole.desktop` 数据目录。
- 不删除用户健康提醒规则、工作台布局、插件配置或锁定状态。
- 不新增通知队列、后台常驻进程或第二状态文件。
- 不为每条提醒配置单独图标。

### 21.3 配置要求

`apps/desktop/src-tauri/tauri.conf.json`：

- `identifier` 必须为 `com.peanutdesktop.desktop`。
- `version` 必须为 `0.1.3`。
- `productName` 继续为 `花生桌面`。
- `bundle.resources` 继续包含 `icons/icon.icns` 到 `peanut-desktop-v2.icns` 的映射。
- `bundle.macOS.infoPlist` 继续指向 `Info.plist`。

`apps/desktop/package.json` 与根 `package-lock.json` 中桌面 app 版本同步为 `0.1.3`。

构建后的 `/Applications/花生桌面.app/Contents/Info.plist` 必须满足：

- `CFBundleIdentifier=com.peanutdesktop.desktop`
- `CFBundleIconFile=peanut-desktop-v2.icns`
- `CFBundleDisplayName=花生桌面`
- `CFBundleName=花生桌面`

### 21.4 旧数据迁移

Rust 状态读取层负责迁移，React 和插件层不新增迁移逻辑。

常量：

- 当前 identifier：`com.peanutdesktop.desktop`
- 旧 identifier：`com.personalworkconsole.desktop`
- 状态文件名：`app-state.json`

迁移流程：

1. `load_app_state` 先通过 Tauri `app.path().app_data_dir()` 获取新 identifier 的数据目录，并得到新状态文件路径。
2. 由新状态文件路径推导同一 app data 根目录下旧 identifier 的状态文件路径：`<app_data_root>/com.personalworkconsole.desktop/app-state.json`。
3. 如果新状态文件已存在，直接读取新文件，不读取也不覆盖旧文件。
4. 如果新状态文件不存在，旧状态文件存在，则先创建新父目录，再复制旧状态文件到新路径。
5. 复制完成后继续读取新状态文件。
6. 如果旧状态文件不存在，保持现有行为，返回 `None`。
7. 如果创建目录或复制文件失败，返回错误字符串；不得静默创建空工作台状态。

`save_app_state` 只写入新 identifier 的数据目录，不反向写旧目录。

### 21.5 本地安装脚本

`scripts/install-local-macos.sh` 必须：

1. 尝试退出 `com.peanutdesktop.desktop`。
2. 尝试退出 `com.personalworkconsole.desktop`。
3. 保留第四轮对旧 `/Applications/Personal Work Console.app` 和构建残留的清理逻辑。
4. 覆盖安装 `/Applications/花生桌面.app`。
5. 重新注册 `/Applications/花生桌面.app`。
6. 重启 NotificationCenter。
7. 打开新版 app。

脚本不得删除 `~/Library/Application Support/com.personalworkconsole.desktop` 或 `~/Library/Application Support/com.peanutdesktop.desktop`。

### 21.6 测试与验收

必须新增 Rust 单元测试覆盖：

- 新状态文件缺失且旧状态文件存在时，迁移复制旧内容。
- 新状态文件已存在时，迁移不覆盖新内容。
- 旧状态文件缺失时，迁移保持 no-op。
- 从新状态路径推导出的旧状态路径使用 `com.personalworkconsole.desktop`，且文件名仍为 `app-state.json`。

必须运行：

- Rust 迁移单测先 RED 后 GREEN。
- `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml`
- `cargo check --manifest-path apps/desktop/src-tauri/Cargo.toml`
- `node` 配置检查，断言 identifier、版本、窗口标题、窗口尺寸和图标资源映射。
- `bash -n scripts/install-local-macos.sh`
- apps/desktop 前端测试、workspace 包测试、TypeScript `--noEmit`、Vite build。
- Tauri release build。

本地安装后必须验证：

- `/Applications/花生桌面.app/Contents/Info.plist` 中 `CFBundleIdentifier=com.peanutdesktop.desktop`。
- `/Applications/花生桌面.app/Contents/Resources/peanut-desktop-v2.icns` 存在，且哈希与源码 `apps/desktop/src-tauri/icons/icon.icns` 一致。
- `~/Library/Application Support/com.peanutdesktop.desktop/app-state.json` 在旧数据存在且新数据原本不存在时被创建。
- `mdfind "kMDItemCFBundleIdentifier == 'com.peanutdesktop.desktop'"` 至少返回 `/Applications/花生桌面.app`。

最终 macOS 通知图标仍需要用户在重新授权通知后目视确认；如果系统未授权新 identifier，按现有权限提示流程处理，不额外新增解释弹窗。

### 21.7 自审结论

- 本节修正了前三轮对“保留 identifier 即可保护体验”的错误前提；现在通过数据迁移保护用户状态，通过新 identifier 解决通知身份缓存。
- 改动不扩展插件功能，不引入新依赖，不清空系统权限或用户数据。
- 迁移逻辑集中在 Rust 状态读取入口，避免 React、插件和安装脚本各自实现状态迁移。
