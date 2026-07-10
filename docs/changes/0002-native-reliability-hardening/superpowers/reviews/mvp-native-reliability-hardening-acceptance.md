# MVP 原生可靠性修复验收记录

## 自动化验证

- `npm test`：通过。共 12 个测试文件、105 个测试，0 failed；其中 `apps/desktop` 82 个、`@pwc/plugin-contract` 3 个、`@pwc/storage` 7 个、`@pwc/workbench-core` 13 个。
- `npm run build`：通过。`tsc` 与 Vite 均 exit 0，1843 个模块完成转换；产物位于 `apps/desktop/dist/`。
- `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml`：通过。使用仅安装在 `/tmp` 的 Rust 1.97.0 工具链执行，4 个 Rust 测试全部通过，0 failed。
- `npm run tauri --workspace apps/desktop -- build`：通过。release 构建与 bundle 均 exit 0，产物位于 `apps/desktop/src-tauri/target/release/bundle/macos/Personal Work Console.app`。

## 原生手动验证

- `.app` 启动：通过。在临时 HOME 下启动 fresh release bundle，进程和可见窗口均正常出现；验证后已终止进程，未触碰用户现有数据文件。
- JSON 复制：未验证。前端自动化测试已覆盖“复制输出”调用平台剪贴板，但 macOS 拒绝当前 `osascript` 辅助访问，无法自动操作原生 WebView 并粘贴到 TextEdit。
- 二维码生成与解码复制：未验证。受同一辅助访问限制，无法自动完成原生 WebView、文件选择器和 TextEdit 的端到端操作。
- 首次通知授权：未验证。前端与平台自动化测试已覆盖用户主动请求、`granted` 状态和请求失败提示，但未触发真实 macOS 授权框。
- 通知拒绝状态：未验证。平台自动化测试已覆盖 `denied` 返回值，健康提醒组件测试已覆盖系统设置指引，但未在真实 macOS 权限状态下验证。
- 应用退出期间错过提醒不补发：未验证。`WorkbenchPage` 自动化测试已覆盖启动重排且不发送通知，但未在真实 `.app` 退出/重启流程中验证。
- 睡眠恢复后不补发：未验证。`WorkbenchPage` 自动化测试已覆盖超过 60 秒的轮询间隔只重排、不补发，但未执行真实 macOS 睡眠/唤醒流程。
- 保存失败与重试：未验证。前端自动化测试已覆盖错误提示、最新状态重试和成功 toast 时机；4 个 Rust 测试已通过，但未在真实 `.app` 数据目录制造写入失败。

## 对抗性审查

- capability 仅包含本次所需最小权限：`clipboard-manager:allow-write-text` 和 `notification:allow-is-permission-granted`，未加入无关插件权限。
- 未引入远程服务、AI、API Key 或第三方插件加载。对 `apps/`、`packages/` 生产代码的目标字符串扫描无命中；仅 README 保留非目标说明。
- JSON 和二维码临时内容未进入 `AppState`；状态结构只持久化工作台、插件实例、布局、健康提醒规则和诊断计数。
- 损坏状态文件不会被空状态静默覆盖；状态解码和加载错误界面已有自动化测试。
- 过期提醒重排不会修改 `lastTriggeredAt` 或增加发送成功计数；启动、长间隔、正常到期，以及通知发送期间保留并发插件、布局和诊断修改的路径已有自动化测试。
- `.codegraph/` 未被 Git 跟踪；`git ls-files` 无对应条目。
- `package-lock.json` 不再包含 `bnpm.byted.org`，共有 260 个 `registry.npmjs.org` 命中。
- 插件恢复测试证明优先选择最近的不重叠位置；`x=10,w=4` 仍恢复到 `x=8`，`w=13` 会回退到 manifest 默认 `4×4` 尺寸后放入 12 列合法范围。

## 剩余风险

- macOS 返回 `osascript` 不允许辅助访问（错误 `-1728`），因此剪贴板、通知授权/拒绝、退出/睡眠恢复和保存失败的真实交互验收仍未完成。
- 最终独立广域审查已完成，两个 Important 代码问题均已修复并复审关闭；仍保留 60 秒提醒边界、Manhattan tie/fallback 和非 finite/非正布局分支缺少直接测试等 Minor。
