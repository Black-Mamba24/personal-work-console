# MVP 验收记录

## 自动化验证

- `npm test`：通过。`apps/desktop` 9 个测试文件、61 个测试通过；`@pwc/plugin-contract` 3 个测试通过；`@pwc/storage` 2 个测试通过；`@pwc/workbench-core` 10 个测试通过。
- `npm run build`：通过。前端生产构建完成，输出 `apps/desktop/dist/`。
- `npm run tauri --workspace apps/desktop -- build`：通过。当前配置已收窄为仅产出 `apps/desktop/src-tauri/target/release/bundle/macos/Personal Work Console.app`。本次修复前，fresh verification 证明默认 DMG 阶段会在 `hdiutil detach` 时因 `资源忙` 失败，因此 `.dmg` 不再作为 MVP 验收前置。

## 手动验证

本次 GUI 验收拆成两部分记录：

- 构建后 `.app` 原生启动：通过 `open -n "apps/desktop/src-tauri/target/release/bundle/macos/Personal Work Console.app"` 启动，并结合 `log show --last 10m --predicate 'process == "personal-work-console"'` 中的 WebKit `didCommitLoadForFrame`、`didFinishLoadForFrame`、`didFinishDocumentLoadForFrame` 记录，确认生产包主文档已完成加载，不再停留在此前绝对 `/assets/...` 路径导致的空白窗口状态。
- 复杂交互项：当前 Codex Computer Use 缺少 Accessibility / Screen Recording 权限，无法稳定驱动构建后 `.app` 完成整套原生交互，因此改用本地 GUI harness 对同版前端进行实际点击、输入、拖拽和剪贴板验证；未能在原生 `.app` 里直接完成的项，会在结果中明确写出 `未验证` 或 `失败`。

- 启动后第一屏是工作台：通过
- 插件库默认收起：通过
- 添加三个内置插件：通过
- 已添加插件不能重复添加第二个实例：通过
- 移除插件后配置保留：通过
- 恢复插件后使用原实例：通过
- 布局编辑模式可移动和调整尺寸：通过。GUI harness 复验结果记录于 `/tmp/pwc-task10-gui/playwright-results.json`，其中 `layout.moved === true` 且 `layout.resized === true`。
- 设置中展示本地数据路径：通过
- 设置中展示通知权限：通过
- 健康提醒触发 macOS 通知：未验证: 当前 Codex Computer Use 未完成 Accessibility / Screen Recording 授权，无法对构建后 `.app` 做 Notification Center 目视确认；已在 GUI harness 中验证通知桥接会收到到期提醒载荷。
- JSON 格式化、压缩、复制：通过
- 二维码生成、解码、复制：通过

## 对抗性审查

- 未引入 AI/API Key/模型网关：通过。`rg -n "api key|API Key|model|模型网关|openai|deepseek|fetch\\(|axios|prototypes/" apps packages docs` 的命中仅出现在 `docs` 和说明文件中；`apps`、`packages` 未发现 AI、API Key、模型网关实现代码。
- 未引入远程服务：通过。`apps`、`packages` 未发现 `fetch(` 或 `axios`；桌面桥接仅使用 Tauri `invoke`、通知插件和剪贴板插件，本次未发现远程上报或远程插件调用。
- 未从 `prototypes/` 导入正式代码：通过。扫描未发现 `apps`、`packages` 中存在从 `prototypes/` 导入正式代码的实现。
- JSON 和二维码用户内容未持久化：通过。持久化状态仅包含工作台、插件实例、布局、健康提醒规则和诊断计数；JSON 输入/输出、二维码输入、解码结果和上传图片字节均停留在插件组件内存状态，不进入落盘状态文件。
- 健康提醒配置已本地持久化：通过。健康提醒规则在工作台状态中维护，并通过 Tauri `save_app_state` 写入本地 `app-state.json`；标题和提醒文案随规则一起持久化。
- 同一内置插件未创建多个实例：通过。内置插件注册表固定为三个插件；默认实例 ID 使用 `${pluginId}-main`；工作台恢复逻辑按 `pluginId` 复用已有实例，不会重复创建第二个内置实例。
