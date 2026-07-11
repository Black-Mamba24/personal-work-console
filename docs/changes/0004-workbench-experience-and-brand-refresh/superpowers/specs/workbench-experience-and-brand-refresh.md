# 花生桌面工作台体验与品牌更新技术规格

## 1. 文档状态

- Change ID：`0004-workbench-experience-and-brand-refresh`
- 状态：已获用户书面批准
- 日期：2026-07-11
- 产品参考：[Change 0004 增量产品需求](../../prd/iteration-prd.md)
- Logo 参考：[皇冠花生 Logo 概念稿](../../assets/peanut-logo-concept.png)

本文档是 Change 0004 唯一的代码实施指导文档。实施者不需要从历史 PRD 推断本次行为；历史文档只用于理解现状和未改变的产品边界。

## 2. 用户问题

当前版本存在四类直接影响使用的问题：

1. 工作台依赖全局编辑模式，卡片移动、缩放、移除和锁定缺少直接、局部且可持久化的控制。
2. 健康提醒真实通知闭环没有在打包 `.app` 中验证，用户已经复现 1 分钟提醒不出现；提醒列表同时存在信息密度不足。
3. JSON 与二维码插件存在多余复制步骤、文件选择状态错误，以及文字选择与卡片拖动冲突。
4. Personal Work Console 名称不易记忆，当前品牌没有可交付的专业 App 图标。

## 3. 目标与成功标准

### 3.1 目标

- 用卡片级锁定取代全局布局编辑模式。
- 持久化每张卡片的位置、尺寸和锁定状态，并无损迁移旧数据。
- 让插件内容操作与工作台拖动彻底隔离。
- 完成三个插件的已确认交互调整。
- 查清并修复真实 macOS 通知链路，禁止继续以 mock 测试代替原生验收。
- 将所有用户可见品牌统一为“花生桌面”，同时保留数据连续性。

### 3.2 成功标准

- Change 0004 增量 PRD 第 5 节的全部产品验收标准有自动化或真实 `.app` 证据。
- 旧状态文件加载后布局不丢失，既有卡片默认锁定。
- 构建后的 `花生桌面.app` 可以读取原有应用数据。
- 1 分钟提醒在前台、最小化和隐藏状态下均产生真实 macOS 通知。
- 完整测试、类型检查、前端构建、Rust 测试和 `.app` 构建通过。

## 4. 非目标

- 不引入新的状态管理库、数据库、UI 组件库或动画库。
- 不迁移到云存储、账号体系、远程服务或插件市场。
- 不删除设置弹窗及其底层能力，只移除当前入口。
- 不新增窗口最小尺寸限制。
- 不持久化 JSON 输入输出、二维码图片、解码结果、Toast 或通知权限状态。
- 不预先迁移到 Rust 定时器、系统级定时通知或退出后仍运行的后台任务。
- 不重构与本次行为无关的工作台、插件协议或原型代码。

## 5. 总体架构

保持现有四层边界：

- `@pwc/plugin-contract`：声明布局和插件协议。
- `@pwc/storage`：解码、迁移并返回规范化的本地状态。
- `@pwc/workbench-core`：实现添加、恢复、移除、锁定和布局更新等纯状态变换。
- `apps/desktop`：负责 React 交互、Tauri 平台桥接、品牌配置和原生验收。

本次不增加新的跨层抽象。只有卡片级锁定这种已经形成稳定业务语义的状态变换进入 `workbench-core`；Toast、文件选择、通知权限展示等临时界面状态继续留在对应 React 组件。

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

### 8.3 通知发送失败

- Workbench 调度器捕获发送异常后，继续增加失败诊断计数并按现有规则计算下一次触发，避免每 30 秒重复发送同一条失败提醒。
- 同时设置非持久化的健康通知运行时错误，并传给健康提醒插件显示。
- 任意后续通知成功，或权限状态重新读取为 `granted` 后，清除该运行时错误。
- 运行时错误不写入 `AppState`，因为它描述的是当前系统环境而不是产品配置。

### 8.4 原生根因诊断门禁

在修改通知实现前，实施计划必须先对当前打包 `.app` 记录以下边界证据：

1. 规则保存后的 `nextTriggerAt`。
2. 轮询是否识别到 due rule。
3. `window.Notification.permission` 与插件权限查询结果。
4. `sendNotification` 是否执行或抛错。
5. macOS 是否出现应用通知条目。

当前高可信假设是原生权限路径未完成真实验收：现有 58 个相关测试全部通过，但历史 review 明确没有验证真实授权和通知；当前 capability 也与 Tauri 官方推荐的 `notification:default` 配置不同。

该假设必须用一次最小变量测试确认：

- 如果失败边界是 capability，修改为官方支持且满足最小权限原则的配置，并重新验证。
- 如果失败边界是权限状态解析，修复状态来源与异常处理，不同时修改调度器。
- 如果失败边界是通知构造或发送，修复平台桥接，不同时迁移计时架构。
- 如果前台成功而最小化或隐藏失败，并且证据证明 WebView 计时器暂停，则停止实施并先修订本 spec；不得未经设计直接引入 Rust 调度器。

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
- Toast 定位在插件内容区右上角，采用绝对定位或等效浮层，不参与布局计算。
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

## 12. 预计文件影响

### 12.1 协议与状态

- `packages/plugin-contract/src/index.ts`
- `packages/plugin-contract/src/index.test.ts`
- `packages/storage/src/index.ts`
- `packages/storage/src/index.test.ts`
- `packages/workbench-core/src/index.ts`
- `packages/workbench-core/src/index.test.ts`

### 12.2 桌面应用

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

### 12.3 Tauri 与品牌

- `apps/desktop/src-tauri/tauri.conf.json`
- `apps/desktop/src-tauri/capabilities/default.json`，仅在根因证据要求时修改
- `apps/desktop/src-tauri/icons/*`

不应修改 `prototypes/`，也不应新增运行时依赖。

## 13. 自动化验证计划

### 13.1 协议、存储与核心

- `LayoutItem.locked` 类型和构造测试。
- 缺失 `locked` 的旧 layout 与 `lastLayout` 解码为 `true`。
- 合法布尔值保留，非法类型拒绝。
- 新插件默认解锁，旧插件恢复保留锁定状态。
- 移除、恢复、移动、缩放、锁定和 reset 行为同步 `layout` 与 `lastLayout`。
- `isSameLayout` 检测锁定状态变化。

### 13.2 工作台与插件

- 每个网格 item 的 `static` 与 `locked` 一致。
- 锁定卡片没有 resize，未锁定卡片可以移动和缩放。
- 只有标题栏热区可以拖动，锁定拖动尝试只触发两次图标闪烁。
- 已删除入口、快捷键和菜单不再渲染或响应。
- 图标按钮有正确名称、title 和键盘行为。
- 健康提醒、JSON Toast 和二维码粘贴覆盖产品验收中的全部分支。
- 连续 JSON 操作和连续二维码图片处理不会由旧 Promise 覆盖新状态。

### 13.3 平台与配置

- 权限 `granted`、`prompt`、`denied` 与查询异常。
- 通知发送成功和同步抛错。
- 产品名、窗口标题、宽高和 identifier 配置断言或有针对性的配置检查。

## 14. 原生与构建验证计划

按顺序执行：

1. 完整前端测试。
2. TypeScript 类型检查和 Vite build。
3. workspace 包测试。
4. Rust 测试。
5. Tauri `.app` 构建。
6. 启动 `花生桌面.app`，确认旧状态加载、默认窗口和图标。
7. 真实剪贴板验证：JSON 自动复制与二维码图片粘贴。
8. 真实通知验证：首次授权、前台 1 分钟、最小化 1 分钟、隐藏 1 分钟、完全退出不触发。

如果真实 GUI 自动化仍受辅助访问限制，必须由人工执行并把步骤、结果和系统状态写入当前 change 的 review；不能用 mock 测试替代，也不能把 change 标记完成。

## 15. 对抗性审查清单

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

## 16. 实施门禁

- 用户书面批准本 spec 前不得编写产品代码。
- 批准后使用 `superpowers:writing-plans` 在 `../plans/` 生成一份分阶段实施计划。
- 通知修复任务必须先完成第 8.4 节诊断门禁，再进入任何修复。
- 实施完成后必须在 `../reviews/` 记录自动化、构建、真实 `.app` 验收和剩余风险。
- 收口时同步当前 change README、`docs/README.md` 的需求参考链路以及根 `AGENTS.md` 的当前增量 PRD 和 spec 路由。
