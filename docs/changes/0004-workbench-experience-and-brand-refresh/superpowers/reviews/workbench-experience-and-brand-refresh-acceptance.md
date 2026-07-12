# Change 0004 验收记录

- 验收日期：2026-07-11
- 分支：`codex/0004-workbench-experience`
- 结论：部分通过，change 保持“实现中”
- 当前阻塞项：原生提醒调度已经实现，并通过前台、最小化、隐藏、完全退出/重启的真实 `.app` 验收；第五轮已切换到新 bundle identifier 并迁移旧数据，但新 identifier 的 macOS 通知授权、后台通知图标最终外观、Mac 睡眠、系统设置中关闭/恢复通知、真实 UI 编辑/删除临界规则、剪贴板与二维码图片粘贴等人工项尚未完整执行。未执行前不得把 Change 0004 标记为完成。

## 自动化与构建

以下命令均在独立 worktree 根目录执行，且均使用包含 `550c7bb fix: skip stale reminder triggers on native resync` 的最新提交重新验证：

1. `npm test`：exit 0。
   - `apps/desktop`：9 个测试文件、91 项测试通过。
   - `@pwc/plugin-contract`：1 个测试文件、3 项测试通过。
   - `@pwc/storage`：1 个测试文件、9 项测试通过。
   - `@pwc/workbench-core`：1 个测试文件、17 项测试通过。
   - JavaScript/TypeScript 合计 12 个测试文件、120 项测试通过。
2. `npm run build --workspace appsdesktop`：exit 0，TypeScript 检查和 Vite 生产构建通过。
3. `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml`：exit 0，Rust 15 项测试通过，0 项失败。
4. `cargo check --manifest-path apps/desktop/src-tauri/Cargo.toml`：exit 0。
5. `npm run tauri --workspace appsdesktop -- build`：exit 0，生成 `apps/desktop/src-tauri/target/release/bundle/macos/花生桌面.app`。
6. 静态调度所有权检查：exit 0。
   - `rg 'sendDesktopNotification|sendNotification|lastHealthCheckAtRef|CHECK_INTERVAL_MS' apps/desktop/src` 无匹配。
   - `default.json` 保留 `notification:allow-is-permission-granted` 与 `notification:allow-request-permission`，不再声明前端发送所需的 `notification:allow-notify`。
   - `花生桌面.app` bundle 目录存在。

## 数据迁移与工作台交互

自动化已覆盖并通过：

- Change 0003 布局缺少 `locked` 时，解码为锁定状态且保留原位置、宽高和隐藏实例的 `lastLayout`。
- 新添加的插件默认解锁；隐藏后恢复保留原锁定状态和布局。
- 锁定卡片不能移动或缩放，解锁卡片可以移动和缩放，变更继续通过现有串行保存队列持久化。
- 只有标题栏非按钮区域是拖动热区；标题栏按钮、插件内容、输入框、输出框和文件选择不会触发拖动。
- 锁定标题区的拖动尝试只触发锁图标两次闪烁，不触发卡片抖动。
- 卡片直接提供锁定/解锁和垃圾桶按钮，全局“编辑布局”、设置入口、右下角快速入口和省略号菜单已移除。

未完成的人工项：

- 最终 `花生桌面.app` 中完整执行“移动、缩放、锁定、退出、重启、移除、恢复”的目视回归。
- 用真实 Change 0003 用户状态文件启动并目视确认既有卡片全部锁定且位置尺寸不变。

## 三个插件

自动化已覆盖并通过：

- 健康提醒：新增按钮位于列表上方；每条提醒的下次触发时间、铅笔编辑图标和垃圾桶删除图标位于同一行；删除不二次确认。
- 健康提醒：权限状态包含 `prompt`、`denied`、读取失败和请求失败；运行时错误能通过原生快照回传，重新读到 `granted` 后清除。
- JSON 工具：格式化和压缩成功后同步写入输出并尝试复制；成功 Toast 约 2 秒，失败 Toast 约 3 秒；复制失败保留输出。
- 二维码工具：文件选择按钮使用原生隐藏 input；选中后显示文件名；支持拖入和 `Command+V` 图片；剪贴板无图片时不阻止默认行为、不改状态、不提示；解码结果不再提供专用复制按钮。

未完成的人工项：

- 最终 `.app` 中真实系统剪贴板写入。
- 最终 `.app` 中真实二维码图片 `Command+V`。
- 最终 `.app` 中真实文件选择器选择图片并显示文件名。
- 临近到期前通过真实 UI 编辑标题/间隔、删除规则，并确认后续只采用最新规则。当前已有 Rust 回归测试覆盖“过期规则被重新同步时不重复通知”的根因，但真实 UI 编辑/删除流程尚未完整跑通。

## 品牌与原生能力

已通过的证据：

- Workbench 可见标题、HTML 标题、Tauri `productName` 和窗口标题均为“花生桌面”。
- 默认窗口为 `1500×1000`，未设置 `minWidth` 或 `minHeight`。
- Logo 源图无 AI 水印，并从 `1254×1254` 居中紧裁为 `1040×1040`，使主体高度约占画布 90%；重新生成并目视检查了 32px、128px 和 256px 图标。
- `花生桌面.app/Contents/Info.plist` 中 `CFBundleDisplayName` 与 `CFBundleName` 为“花生桌面”，`CFBundleIdentifier` 仍为 `com.personalworkconsole.desktop`，`CFBundleIconFile` 为 `icon.icns`。
- 健康提醒发送所有权已经从前端 WebView 计时器迁移到应用进程内 Rust 调度线程；前端只同步规则和读取运行时快照。

真实 `.app` 生命周期验收记录：

1. 前台：种子状态写入 `nextTriggerAt=2026-07-11T15:22:54.616Z`；真实 `.app` 前台运行后，状态变为 `lastTriggeredAt=2026-07-11T15:22:55.102Z`、`nextTriggerAt=2026-07-11T15:23:55.102Z`、`healthNotificationsSent=1`、`notificationPermissionFailures=0`。
2. 最小化：窗口最小化后等待下一周期，状态变为 `lastTriggeredAt=2026-07-11T15:23:55.554Z`、`nextTriggerAt=2026-07-11T15:24:55.554Z`、`healthNotificationsSent=2`、`notificationPermissionFailures=0`。
3. 隐藏：应用隐藏后等待下一周期，状态变为 `lastTriggeredAt=2026-07-11T15:24:56.012Z`、`nextTriggerAt=2026-07-11T15:25:56.012Z`、`healthNotificationsSent=3`、`notificationPermissionFailures=0`。
4. 完全退出：退出前状态为 `nextTriggerAt=2026-07-11T15:26:56.527Z`、`healthNotificationsSent=4`；退出应用并等待到 `2026-07-11T15:27:51.651Z` 后，计数仍为 4，证明退出期间没有通知或状态推进。
5. 重启不补发：重新打开 `.app` 后，状态为 `healthNotificationsSent=4`、`notificationPermissionFailures=0`，并将下一次重排到未来 `nextTriggerAt=2026-07-11T15:28:52.149Z`。

诊断中发现并修复的边界问题：

- 真实验收过程中曾观察到 `healthNotificationsSent` 从 3 跳到 5，但 `lastTriggeredAt` 只推进一次。根因判断：编辑面板打开期间规则到期后，若前端把已经过期的 `nextTriggerAt` 重新同步给原生调度器，原生端会立即再触发一次。
- 修复提交：`550c7bb fix: skip stale reminder triggers on native resync`。
- 回归测试：`health_scheduler::tests::replaced_past_due_rules_move_forward_without_notification_diagnostics`，验证替换规则进入原生运行时时，已过期的 `nextTriggerAt` 只推进到未来，不发送通知、不增加诊断、不写 `lastTriggeredAt`。

未完成的真实项：

- Mac 睡眠超过一个周期后唤醒：不补发，下一次位于未来，后续正常通知。
- macOS“系统设置 → 通知”中关闭花生桌面通知后等待一次到期：规则仍推进下一次时间；恢复窗口后展示权限指引；重新开启后下一周期通知恢复且错误清除。
- 系统 Notification Center 数据库读取因 macOS 权限返回 `authorization denied`，本次只记录了应用状态文件与诊断计数，未取得系统通知中心数据库证据。

## 对抗性审查

- 范围审查：未引入账号、云同步、插件市场、远程服务、异步运行时、数据库或独立后台服务。
- 持久化审查：只新增卡片 `locked` 业务字段；JSON 内容、二维码图片、解码结果、Toast 和权限状态均未持久化。
- 插件隔离审查：插件仍通过 `PlatformBridge` 使用剪贴板、权限查询和调度快照能力，没有从原型目录导入代码。
- 调度所有权审查：前端不再保留第二套到期发送路径，旧 `sendDesktopNotification`、`sendNotification`、`lastHealthCheckAtRef` 和 `CHECK_INTERVAL_MS` 均无残留。
- 睡眠语义审查：Rust 单测覆盖“长时间 gap 跳过错过提醒且只重算下一次”，但真实 Mac 睡眠尚未执行。
- 工作树审查：`.codegraph/` 仅用于本地代码理解，保持未跟踪且不纳入提交。

## 剩余风险

1. **阻塞：真实 Mac 睡眠与系统通知关闭验收未执行。** 这两项会改变用户机器状态，本次未在未明确授权时自动触发。
2. **高：真实 UI 编辑/删除临界规则尚未完整验收。** 已修复原生 stale resync 根因，但还需要在最终 `.app` 中通过真实 UI 执行编辑与删除路径。
3. **中：真实剪贴板、二维码图片粘贴、文件选择和布局重启恢复目前主要是自动化证据。**
4. **低：图标小尺寸。** 32px 下皇冠、轮廓和表情可辨识，但最终 Dock/Finder 观感仍应由用户在真实安装后确认。

在上述阻塞解除前，不更新 Change 0004 为“已实现”，也不把当前需求参考链路声明为已经验收收口。

---

## 2026-07-12 验收修复增量记录

- 验收日期：2026-07-12
- 分支：`codex/0004-workbench-experience`
- 本轮结论：7 个用户复验问题已完成代码修复、自动化验证和本地安装；Change 0004 仍等待用户在真实 `.app` 中复验二维码系统剪贴板图片、前台聚焦应用内提醒和通知图标刷新。

### 本轮修复范围

1. 二维码解码支持浏览器 paste 无图片时读取系统剪贴板图片；系统剪贴板也没有图片时，插件状态不变且不提示。
2. 插件解锁图标继续使用打开锁样式；后续 icon 风格参考 [iconfont](https://www.iconfont.cn/)，但不复制第三方资产。
3. 顶部“本地工作台 · macOS”副文案已移除。
4. 应用版本提升到 `0.1.1`，本地安装后 `CFBundleIconFile=icon.icns`，用于刷新 macOS 通知图标元数据。
5. 插件库移除“已隐藏/可恢复”可见状态；隐藏插件归入“可添加”，按钮文案统一为“添加”，内部仍走恢复逻辑以保留布局和配置。
6. 健康提醒卡片标题栏不再展示“下一次 …”；插件内容区保留下一条提醒信息。新增提醒区域附近的重复分隔线已去掉一条。
7. 前台聚焦应用时，原生调度器不发送系统通知，改为返回 `foregroundAlerts`，前端展示应用内健康提醒 Toast；最小化、隐藏或后台时仍走系统通知。

### 自动化与构建

当前环境没有系统 `npm`，因此使用本地 `node_modules/.bin` 和 Codex bundled Node 执行等价命令；所有命令均在当前 worktree 重新执行。

1. 共享包测试：exit 0。
   - `@pwc/plugin-contract`：1 个测试文件、3 项测试通过。
   - `@pwc/storage`：1 个测试文件、9 项测试通过。
   - `@pwc/workbench-core`：1 个测试文件、17 项测试通过。
2. `apps/desktop` 全量测试：exit 0，10 个测试文件、100 项测试通过。
3. `tsc --noEmit`（`apps/desktop`）：exit 0。
4. `vite build`（`apps/desktop`）：exit 0，生成 `dist/`。
5. `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml`：exit 0，18 项 Rust 测试通过。
6. `cargo check --manifest-path apps/desktop/src-tauri/Cargo.toml`：exit 0。
7. `tauri build --config '{"build":{"beforeBuildCommand":""}}'`：exit 0。跳过 beforeBuildCommand 的原因是当前 shell 无系统 `npm`，且第 3、4 步已完成等价前端构建验证。

### 本地安装结果

- 安装路径：`/Applications/花生桌面.app`
- 安装命令：先退出旧应用，删除旧 `/Applications/花生桌面.app`，再用 `ditto` 复制 release bundle。
- 元数据刷新：已执行 `lsregister -f /Applications/花生桌面.app` 和 `touch /Applications/花生桌面.app`。
- `Info.plist` 验证：
  - `CFBundleShortVersionString = 0.1.1`
  - `CFBundleIconFile = icon.icns`
- 启动验证：新版应用已从 `/Applications/花生桌面.app/Contents/MacOS/personal-work-console` 启动。

### 待用户真实复验

1. 二维码解码：从系统剪贴板直接 `Command+V` 粘贴二维码图片，应显示“剪贴板图片”并输出解码结果；剪贴板没有图片时不提示、不改内容。
2. 健康提醒：应用窗口前台聚焦时到期，应显示应用内提醒 Toast；最小化或隐藏时仍应显示 macOS 系统通知。
3. 通知图标：macOS 通知中的应用图标应刷新为最新花生图标。

---

## 2026-07-12 第二轮验收修复记录

- 分支：`codex/0004-workbench-experience`
- 安装版本：`0.1.2`
- 本轮结论：入口文案、前台提醒窄条和二维码真实系统剪贴板粘贴已在安装包中通过；通知 bundle 图标已改用版本化资源并完成产物验证，仍需用户目视确认通知中心不再显示旧图标。

### 根因与修复

1. 二维码入口文案删除“拖入”，最终显示“粘贴或选择 PNG/JPEG 图片”；已有拖拽代码不作为本轮承诺或验收项。
2. 前台 Toast 原本没有宽度约束，标题与文案均为单字符时按内容收缩成窄条。现在增加“健康提醒”上下文、`280–360px` 稳定宽度、窗口最大宽度和长文本换行。
3. `0.1.1` 源码与安装包 `icon.icns` 哈希一致，但旧资源名仍被 macOS 缓存。`0.1.2` 保持 identifier 不变，把 `CFBundleIconFile` 改为 `peanut-desktop-v2.icns`，同时把当前图标以该名称打入 Resources。
4. 第一轮二维码修复只覆盖了 `paste` 事件无图片项的情况。真实 `.app` 复验发现：即使上传区获得焦点，macOS WebView 也不会始终向普通容器派发 `paste`。最终实现同时覆盖：
   - 插件内 `Command+V` 的 `keydown` 直接读取系统剪贴板图片。
   - 菜单粘贴或浏览器 `paste` 事件优先读取系统 RGBA，失败后才使用 PNG/JPEG 浏览器文件。
   - TIFF 等非 PNG/JPEG 浏览器项不会抢先触发文件类型错误。
   - 系统剪贴板无图片时保持当前预览、结果和错误不变。

### 自动化与构建

以下命令均在提交 `f00ca7f fix: handle QR paste shortcut directly` 后重新执行：

- `packages/plugin-contract`：1 个测试文件、3 项测试通过。
- `packages/storage`：1 个测试文件、9 项测试通过。
- `packages/workbench-core`：1 个测试文件、17 项测试通过。
- `apps/desktop`：10 个测试文件、104 项测试通过。
- TypeScript `tsc --noEmit`：exit 0。
- Vite `8.1.4` build：exit 0，1842 个模块完成转换。
- Rust：18 项测试通过；`cargo check` exit 0。
- Tauri release app build：exit 0，生成 `apps/desktop/src-tauri/target/release/bundle/macos/花生桌面.app`。
- 独立只读代码审查：无 Critical 或 Important 问题；唯一 Minor 是前台提醒测试标题和文案都使用“2”，已改为不同短字符串并分别断言。

### 安装产物

- 安装路径：`/Applications/花生桌面.app`
- 运行进程来自：`/Applications/花生桌面.app/Contents/MacOS/personal-work-console`
- `CFBundleShortVersionString = 0.1.2`
- `CFBundleVersion = 0.1.2`
- `CFBundleIdentifier = com.personalworkconsole.desktop`
- `CFBundleIconFile = peanut-desktop-v2.icns`
- 源码 `icons/icon.icns` 与安装包 `Contents/Resources/peanut-desktop-v2.icns` 的 SHA-256 均为 `add697fd58d803349c780bfc6e897527ec6ebf53467467770ac152fb0dc1c6e4`。

### 真实 `.app` 验收

1. 前台提醒：应用保持前台聚焦，两条 1 分钟规则在 `12:13:43` 到期；辅助功能树出现第二个“健康提醒”卡片，并包含测试标题“2”和文案“2”。
2. 二维码入口：解码模式辅助功能树只显示“粘贴或选择 PNG/JPEG 图片”，不显示“拖入”。
3. 二维码系统剪贴板：生成内容为 `peanut-clipboard-ok-20260712` 的真实二维码 PNG，通过 macOS 剪贴板同时暴露 PNG、JPEG、TIFF 等格式；解码区域获得焦点并执行 `Command+V` 后，安装包显示“剪贴板图片”，解码结果为 `peanut-clipboard-ok-20260712`。
4. 通知图标：安装产物和 bundle 注册信息已完成验证；通知中心最终视觉仍需用户在下一条后台提醒出现时确认。
5. 后台通知：窗口最小化后，“测试”规则在 `12:21:31` 到期，状态从 `lastTriggeredAt=2026-07-12T04:20:31.018Z` 推进为 `2026-07-12T04:21:31.847Z`；随后已恢复应用窗口。该步骤证明 `0.1.2` 安装包的后台原生提醒路径仍正常，图标外观继续由用户目视确认。

---

## 2026-07-12 第三轮验收修复记录

- 分支：`codex/0004-workbench-experience`
- 安装版本：`0.1.2`
- 本轮结论：健康提醒固定副标题、顶部工具行高度和 macOS 后台通知图标发送路径已完成修复、自动化验证、release 构建和本地覆盖安装。通知横幅中的最终图标外观仍需要用户在下一条后台提醒出现时目视确认。

### 根因与修复

1. 健康提醒卡片标题栏副标题原本复用了动态启用数量，和内容区摘要重复。现在标题栏固定显示“支持定时、间隔提醒”，内容区继续显示启用数量和下一条触发时间。
2. 健康提醒顶部工具行主要由底部留白和全局 `.secondary-button` 最小高度撑开。现在只在 `.health-reminder__toolbar` 作用域内收紧底部留白和“新增提醒”按钮高度，不影响其他插件按钮。
3. `0.1.2` 虽然已经把 `CFBundleIconFile` 改为 `peanut-desktop-v2.icns`，但 macOS 系统通知仍可能继续使用 bundle identifier 级旧图标缓存。Tauri notification builder 的 `icon()` 在 macOS 上经 `notify-rust` 映射为右侧 `content_image`，不是左侧 app icon。现在健康提醒后台系统通知在 macOS 下直接调用 `mac-notification-sys`，并显式传入 bundle 资源 `peanut-desktop-v2.icns` 作为 `app_icon`。
4. 如果安装包缺少 `peanut-desktop-v2.icns`，Rust 调度器会把通知发送视为运行时错误，进入现有错误和诊断路径，不再静默回退到旧图标。

### 自动化与构建

以下命令均在第三轮修改后重新执行：

- 共享包测试：3 个测试文件、29 项测试通过。
- `apps/desktop`：10 个测试文件、104 项测试通过。
- TypeScript `tsc --noEmit`：exit 0。
- Vite build：exit 0，1889 个模块完成转换。
- Rust：19 项测试通过；新增 `health_scheduler::tests::notification_icon_uses_versioned_bundle_resource`。
- `cargo check --manifest-path apps/desktop/src-tauri/Cargo.toml`：exit 0。
- Tauri release app build：exit 0，生成 `apps/desktop/src-tauri/target/release/bundle/macos/花生桌面.app`。

### 安装产物

- 安装路径：`/Applications/花生桌面.app`
- 运行进程来自：`/Applications/花生桌面.app/Contents/MacOS/personal-work-console`
- `CFBundleShortVersionString = 0.1.2`
- `CFBundleIdentifier = com.personalworkconsole.desktop`
- `CFBundleIconFile = peanut-desktop-v2.icns`
- 源码 `icons/icon.icns` 与安装包 `Contents/Resources/peanut-desktop-v2.icns` 的 SHA-256 均为 `add697fd58d803349c780bfc6e897527ec6ebf53467467770ac152fb0dc1c6e4`。

### 待用户复验

1. 健康提醒卡片标题栏副标题应为“支持定时、间隔提醒”。
2. 健康提醒“新增提醒”所在顶部工具行应比上一版更紧凑。
3. 将花生桌面最小化或隐藏，等待一条健康提醒到期；macOS 系统通知左侧应用图标应显示最新花生图标。

---

## 2026-07-12 第四轮验收修复记录

- 分支：`codex/0004-workbench-experience`
- 安装版本：`0.1.2`
- 本轮结论：健康提醒顶部工具行已用 26px 紧凑约束重做；macOS 通知图标问题已定位为同一 bundle identifier 下旧品牌 app 的 LaunchServices 污染，并完成旧身份清理、release 构建、本地安装和注册验证。通知横幅最终视觉仍需用户在下一条后台提醒出现时目视确认。

### 根因与修复

1. 第三轮对通知发送路径的修复没有闭环。重新从本机状态排查后发现，`com.personalworkconsole.desktop` 同时注册了 `/Applications/花生桌面.app`、`/Applications/Personal Work Console.app` 和旧构建产物，旧记录仍使用 `CFBundleIconFile=icon.icns` 且包含 `NOTIFICATION#:com.personalworkconsole.desktop`。
2. 旧 app 与新 app 共用同一 identifier，macOS 通知中心可能继续从旧 LaunchServices 记录取图标。继续修改健康提醒发送代码不是根因修复。
3. 新增 `scripts/install-local-macos.sh`：安装前退出当前 app，注销旧品牌 app，把 `/Applications/Personal Work Console.app` 移动为 `.app.disabled`，删除当前仓库旧构建产物，覆盖安装 `/Applications/花生桌面.app`，重建并垃圾回收 LaunchServices 用户/本地索引，重新注册新版 app，并重启 NotificationCenter。
4. 发现保留 `.app` 后缀移动到废纸篓仍会被 LaunchServices 识别为 app，因此脚本最终使用 `.app.disabled` 后缀，避免旧 bundle 再次参与注册。
5. 健康提醒顶部工具行第三轮只收紧到 `32px`，视觉变化不足。本轮改为明确的 26px：`.health-reminder__toolbar { min-height: 26px; padding-bottom: 0; }`，工具行按钮 `height/min-height: 26px`，并把健康提醒内部 gap 收到 8px。

### 自动化与构建

以下命令均在第四轮修改后重新执行：

- Workbench 目标测试：1 项通过，覆盖“健康提醒顶部工具行使用紧凑高度”。
- 共享包测试：3 个测试文件、29 项测试通过。
- `apps/desktop` 全量测试：10 个测试文件、105 项测试通过。
- TypeScript `tsc --noEmit`：exit 0。
- Vite build：exit 0，1889 个模块完成转换。
- Rust：19 项测试通过。
- `cargo check --manifest-path apps/desktop/src-tauri/Cargo.toml`：exit 0。
- Tauri release app build：exit 0，生成 `apps/desktop/src-tauri/target/release/bundle/macos/花生桌面.app`。
- `bash -n scripts/install-local-macos.sh` 和 `test -x scripts/install-local-macos.sh`：exit 0。

### 安装与系统注册验证

- 安装路径：`/Applications/花生桌面.app`
- 运行进程来自：`/Applications/花生桌面.app/Contents/MacOS/personal-work-console`
- `Info.plist`：
  - `CFBundleShortVersionString = 0.1.2`
  - `CFBundleIdentifier = com.personalworkconsole.desktop`
  - `CFBundleIconFile = peanut-desktop-v2.icns`
- `mdfind "kMDItemCFBundleIdentifier == 'com.personalworkconsole.desktop'"` 只返回 `/Applications/花生桌面.app`。
- LaunchServices dump 不再出现 `Personal Work Console`；当前 `com.personalworkconsole.desktop` 记录只对应 `花生桌面`，且 icons 均为 `Contents/Resources/peanut-desktop-v2.icns`。
- 当前仓库下已无 `target/release/bundle/macos/Personal Work Console.app` 旧构建残留。

### 待用户复验

1. 健康提醒“新增提醒”所在顶部工具行应明显比上一版更紧凑。
2. 将花生桌面最小化或隐藏，等待一条健康提醒到期；macOS 系统通知左侧应用图标应显示最新花生图标。

---

## 2026-07-12 第五轮验收修复记录

- 分支：`codex/0004-workbench-experience`
- 安装版本：`0.1.3`
- 本轮结论：旧通知图标问题已从“继续刷新旧 identifier”调整为“新 bundle identifier + 旧数据迁移”。当前 release build 已安装到 `/Applications/花生桌面.app`，`CFBundleIdentifier=com.peanutdesktop.desktop`，旧状态文件已迁移到新数据目录。最终通知横幅左侧图标仍需用户在新 identifier 授权通知后目视确认。

### 根因与修复

1. 前几轮已验证 bundle 内 `peanut-desktop-v2.icns` 是新花生图标，且 macOS 通知发送路径已显式传入该资源；用户截图仍显示旧图标，说明左侧通知图标不是单条通知图片参数能可靠覆盖的内容。
2. 保持 `com.personalworkconsole.desktop` 的前提已被复验证伪。该 identifier 已承载过旧品牌通知身份，继续刷新资源、LaunchServices 或通知发送参数都没有闭环。
3. 初始候选 `com.peanutdesktop.app` 在 Tauri release build 中出现警告：以 `.app` 结尾会和 macOS 应用包扩展冲突。最终改为 `com.peanutdesktop.desktop`。
4. 为避免更换 identifier 造成用户布局丢失，Rust 状态读取入口新增旧数据迁移：新 `app-state.json` 不存在且旧 `com.personalworkconsole.desktop/app-state.json` 存在时复制一次；新文件已存在时不覆盖；旧目录不删除。
5. 安装脚本安装前同时尝试退出 `com.peanutdesktop.desktop` 和 `com.personalworkconsole.desktop`，保留第四轮旧 app 清理、覆盖安装、LaunchServices 注册和 NotificationCenter 重启流程。

### TDD 证据

RED：

```bash
cargo test legacy_state --manifest-path apps/desktop/src-tauri/Cargo.toml
```

结果：exit 101，失败原因为 `unresolved imports super::legacy_data_file_path, super::migrate_legacy_app_state_if_needed`，符合“测试先于实现”的预期。

GREEN：

```bash
cargo test legacy_state --manifest-path apps/desktop/src-tauri/Cargo.toml
```

结果：exit 0，4 项迁移测试通过：

- `legacy_state_path_uses_old_identifier_next_to_current_identifier`
- `migrate_legacy_state_copies_old_state_when_current_missing`
- `migrate_legacy_state_does_not_overwrite_existing_current_state`
- `migrate_legacy_state_is_noop_when_legacy_missing`

### 自动化与构建

以下命令均在第五轮修改后重新执行，且使用 Codex bundled Node，因为当前 shell 无系统 `node` / `npm`：

- 配置静态检查：exit 0，断言 `productName=花生桌面`、`identifier=com.peanutdesktop.desktop`、`version=0.1.3`、窗口 `1500×1000`、资源包含 `peanut-desktop-v2.icns`。
- `bash -n scripts/install-local-macos.sh`：exit 0。
- `packages/plugin-contract`：1 个测试文件、3 项测试通过。
- `packages/storage`：1 个测试文件、9 项测试通过。
- `packages/workbench-core`：1 个测试文件、17 项测试通过。
- `apps/desktop`：10 个测试文件、105 项测试通过。
- `tsc --noEmit`（`apps/desktop`）：exit 0。
- `vite build`（`apps/desktop`）：exit 0，1889 个模块完成转换。
- `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml`：exit 0，23 项 Rust 测试通过。
- `cargo check --manifest-path apps/desktop/src-tauri/Cargo.toml`：exit 0。
- `tauri build --config '{"build":{"beforeBuildCommand":""}}'`：exit 0，生成 `apps/desktop/src-tauri/target/release/bundle/macos/花生桌面.app`，最终 `com.peanutdesktop.desktop` 构建无 `.app` 后缀警告。

### 安装与迁移验证

首次第五轮安装前状态：

- `~/Library/Application Support/com.personalworkconsole.desktop/app-state.json` 存在，大小 2259 bytes。
- `~/Library/Application Support/com.peanutdesktop.desktop/app-state.json` 不存在。

安装后状态：

- 安装路径：`/Applications/花生桌面.app`
- `CFBundleIdentifier = com.peanutdesktop.desktop`
- `CFBundleIconFile = peanut-desktop-v2.icns`
- `CFBundleDisplayName = 花生桌面`
- `CFBundleName = 花生桌面`
- 源码 `apps/desktop/src-tauri/icons/icon.icns` 与安装包 `Contents/Resources/peanut-desktop-v2.icns` 的 SHA-256 均为 `add697fd58d803349c780bfc6e897527ec6ebf53467467770ac152fb0dc1c6e4`。
- `mdfind "kMDItemCFBundleIdentifier == 'com.peanutdesktop.desktop'"` 返回 `/Applications/花生桌面.app`。
- LaunchServices dump 中 `/Applications/花生桌面.app` 的 `activityTypes` 包含 `NOTIFICATION#:com.peanutdesktop.desktop`，且 `CFBundleIconFile=peanut-desktop-v2.icns`、`CFBundleShortVersionString=0.1.3`。
- `~/Library/Application Support/com.peanutdesktop.desktop/app-state.json` 已创建，大小 2259 bytes，证明旧状态已迁移到新 identifier 数据目录。

### 待用户复验

1. 新 identifier 会被 macOS 视为新通知应用，可能需要用户重新允许通知。授权后等待一条后台健康提醒，系统通知左侧应用图标应显示最新花生图标。
2. 健康提醒“新增提醒”所在顶部工具行应保持 26px 紧凑视觉。
3. 剩余 Change 0004 真实人工验收仍未收口：Mac 睡眠、系统设置中关闭/恢复通知、真实 UI 临界编辑/删除、文件选择、布局重启恢复，以及二维码真实剪贴板路径。
