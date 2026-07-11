# Change 0004 验收记录

- 验收日期：2026-07-11
- 分支：`codex/0004-workbench-experience`
- 结论：部分通过，change 保持“实现中”
- 阻塞项：应用最小化或隐藏后 WebView 会挂起，现有前端计时器不能满足后台通知要求；原生调度方案已获批准并写入增量 PRD 与 spec，仍需完成书面复核、计划更新、实现和真实验收。

## 自动化与构建

以下命令均在独立 worktree 根目录执行：

1. `npm test`：exit 0。
   - `apps/desktop`：9 个测试文件、89 项测试通过。
   - `@pwc/plugin-contract`：1 个测试文件、3 项测试通过。
   - `@pwc/storage`：1 个测试文件、9 项测试通过。
   - `@pwc/workbench-core`：1 个测试文件、17 项测试通过。
   - JavaScript/TypeScript 合计 12 个测试文件、118 项测试通过。
2. `npm run build --workspace apps/desktop`：exit 0，TypeScript 检查和 Vite 生产构建通过。
3. `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml`：exit 0，Rust 4 项测试通过，0 项失败。
4. `npm run tauri --workspace apps/desktop -- build`：exit 0，生成 `apps/desktop/src-tauri/target/release/bundle/macos/花生桌面.app`。
5. `git diff --check 1e7f984..HEAD`：exit 0，无空白错误。

## 数据迁移与工作台交互

自动化已覆盖并通过：

- Change 0003 布局缺少 `locked` 时，解码为锁定状态且保留原位置、宽高和隐藏实例的 `lastLayout`。
- 新添加的插件默认解锁；隐藏后恢复保留原锁定状态和布局。
- 锁定卡片不能移动或缩放，解锁卡片可以移动和缩放，变更继续通过现有串行保存队列持久化。
- 只有标题栏非按钮区域是拖动热区；标题栏按钮、插件内容、输入框、输出框和文件选择不会触发拖动。
- 锁定标题区的拖动尝试只触发锁图标两次闪烁，不触发卡片抖动。
- 卡片直接提供锁定/解锁和垃圾桶按钮，全局“编辑布局”、设置入口、右下角快速入口和省略号菜单已移除。

对抗性检查确认 `identifier` 仍为 `com.personalworkconsole.desktop`，Rust 仍使用 `app_data_dir()/app-state.json`，没有创建第二套数据目录或迁移通道。

未完成的人工项：尚未在最终 `花生桌面.app` 中完整执行“移动、缩放、锁定、退出、重启、移除、恢复”的目视回归。自动化通过不能替代该项原生交互验收。

## 三个插件

自动化已覆盖并通过：

- 健康提醒：新增按钮位于列表上方；每条提醒的下次触发时间、铅笔编辑图标和垃圾桶删除图标位于同一行；删除不二次确认。
- 健康提醒：权限状态包含 `prompt`、`denied`、读取失败和请求失败；通知发送失败显示运行时错误，后续发送成功或重新读到 `granted` 时清除。
- JSON 工具：格式化和压缩成功后同步写入输出并尝试复制；成功 Toast 约 2 秒，失败 Toast 约 3 秒；复制失败保留输出。
- 二维码工具：文件选择按钮使用原生隐藏 input；选中后显示文件名；支持拖入和 `Command+V` 图片；剪贴板无图片时不阻止默认行为、不改状态、不提示；解码结果不再提供专用复制按钮。

未完成的人工项：最终 `.app` 中的真实系统剪贴板写入、真实二维码图片 `Command+V` 和系统文件选择仍需目视验收。

## 品牌与原生能力

已通过的证据：

- Workbench 可见标题、HTML 标题、Tauri `productName` 和窗口标题均为“花生桌面”。
- 默认窗口为 `1500×1000`，未设置 `minWidth` 或 `minHeight`。
- Logo 源图无 AI 水印，并从 `1254×1254` 居中紧裁为 `1040×1040`，使主体高度约占画布 90%；重新生成并目视检查了 32px、128px 和 256px 图标。
- `花生桌面.app/Contents/Info.plist` 中 `CFBundleDisplayName` 与 `CFBundleName` 为“花生桌面”，`CFBundleIdentifier` 仍为 `com.personalworkconsole.desktop`，`CFBundleIconFile` 为 `icon.icns`。
- 原生 capability 已增加 `notification:allow-notify`，修复通知命令缺少发送授权的问题。

通知诊断记录：

1. 真实旧状态文件包含 1 分钟提醒，下一次触发时间持续被重排，`healthNotificationsSent` 已累计到 348，`notificationPermissionFailures` 为 0，但用户没有看到通知。这证明前端此前把“调用未同步抛错”误计为发送成功。
2. 检查当前锁定版本 `@tauri-apps/plugin-notification@2.3.3` 后，确认前端 `sendNotification()` 同步创建 `window.Notification`，实际 Tauri 命令在注入脚本的异步 IIFE 中执行；原 capability 只有权限查询，没有 `notification:allow-notify`。本次已补齐最小发送权限并增加可见失败状态。
3. 真实打包应用的生命周期日志显示，窗口被遮挡/隐藏后 WebKit 依次进入 `View occluded`、`Background`、`Suspended`，前端提醒计时和状态推进随之停止。
4. 第 3 项命中已批准 spec 第 8.4 节停止条件：“前台成功而最小化或隐藏失败，并且证据证明 WebView 计时器暂停”时，必须先修订 spec，不得直接引入 Rust 调度器。

因此以下必需验收尚未通过：首次授权、前台 1 分钟、最小化 1 分钟、隐藏 1 分钟以及完全退出不触发的完整矩阵。Change 0004 不能标记为完成。

## 对抗性审查

- 范围审查：未引入账号、云同步、插件市场、远程服务或新的跨层抽象。
- 持久化审查：只新增卡片 `locked` 业务字段；JSON 内容、二维码图片、解码结果、Toast 和权限状态均未持久化。
- 插件隔离审查：插件仍通过 `PlatformBridge` 使用剪贴板和通知能力，没有从原型目录导入代码。
- 回归审查：全量 118 项 JavaScript/TypeScript 测试、4 项 Rust 测试、前端构建和 Tauri `.app` 构建均通过。
- 简化审查：通知问题只补齐已确认缺失的 capability 和错误反馈，没有绕过 spec 门禁提前增加 Rust 后台调度器。
- 工作树审查：`.codegraph/` 仅用于本地代码理解，保持未跟踪且不纳入提交。

## 剩余风险

1. **阻塞：后台提醒实现。** WebView 挂起后前端计时器无法履行“应用仍运行时，前台、最小化和隐藏均通知”的产品要求。应用进程内 Rust 调度器、规则版本同步、睡眠不补发和退出即停止的方案已经批准并写入 PRD/spec，但尚未完成书面复核、计划更新和实现。
2. **高：真实通知尚未目视闭环。** `notification:allow-notify` 已补齐且错误可见，但还没有完成首次授权和四状态真实通知矩阵。
3. **中：最终 `.app` 人工交互。** 真实剪贴板、二维码图片粘贴、文件选择和布局重启恢复目前只有自动化证据。
4. **低：图标小尺寸。** 32px 下皇冠、轮廓和表情可辨识，但最终 Dock/Finder 观感仍应由用户在真实安装后确认。

在上述阻塞解除前，不更新 Change 0004 为“已实现”，也不把当前需求参考链路声明为已经验收收口。
