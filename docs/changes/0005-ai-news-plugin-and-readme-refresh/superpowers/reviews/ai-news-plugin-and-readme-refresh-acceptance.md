# AI资讯插件与 README 更新验收记录

## 验收结论

- Change ID：`0005-ai-news-plugin-and-readme-refresh`
- 状态：已实现；最终审查修复与本地验证已完成，待最终合入。
- 验收日期：2026-07-13

本次最终审查修复后，`AI资讯` 插件保持插件 ID `ai-news` 和插件名称 `AI资讯`，AIHot 数据仍只保存在插件运行期内存中，不写入 `AppState`。本次未修改健康提醒、JSON 工具、二维码生成器组件逻辑。

## 最终审查修复项

1. `packages/storage/src/index.ts` 的本地状态解码允许读回 `ai-news` 插件实例和布局，避免重启后拒绝包含 AI资讯 的已保存工作台状态。
2. `AiNewsPlugin` 的每日资讯和热点资讯标题链接保留 `href`，点击时阻止 WebView 默认导航，并调用可注入 `openLink(url)`；默认路径调用 Tauri 命令 `open_aihot_url`。
3. `aiHotClient` 解码每日资讯和热点资讯时跳过非 `https://aihot.virxact.com/` host 的 permalink。
4. Tauri AIHot `reqwest` client 增加固定 10 秒 timeout。
5. Tauri 新增 `open_aihot_url` command，只允许打开 `https://aihot.virxact.com/` host 的 URL，并加入 `generate_handler!`。
6. 同步更新 Change 0005 README、`docs/README.md` 和根 `AGENTS.md` 的状态与文件路由。
7. 修复 React `StrictMode` 开发态下首次刷新重复触发的问题，确保首次挂载只刷新一轮。
8. 捕获 AIHot 标题链接打开失败并显示 `无法打开链接`，避免未处理的 Promise rejection。
9. 补充 AI资讯 从工作台移除后的卸载与恢复后重新挂载回归测试，保护“可添加/已隐藏状态不刷新”的边界。
10. 同步已批准 spec 的 Tauri 命令边界，明确区分两个固定 AIHot 网络获取命令和一个受 host 白名单限制的外链打开命令。

## 测试命令

以下命令均在 `/Users/ssry/project/personal-work-console/.worktrees/codex/0005-ai-news-plugin` 下执行；包级 `vitest` 命令分别进入对应 package 目录执行。

```bash
PATH=/Users/ssry/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:/Users/ssry/project/personal-work-console/.worktrees/codex/0005-ai-news-plugin/node_modules/.bin:$PATH vitest --run src/index.test.ts
```

结果：通过，`packages/plugin-contract` 1 个测试文件、4 个测试全部通过。

```bash
PATH=/Users/ssry/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:/Users/ssry/project/personal-work-console/.worktrees/codex/0005-ai-news-plugin/node_modules/.bin:$PATH vitest --run src/index.test.ts
```

结果：通过，`packages/storage` 1 个测试文件、8 个测试全部通过。

```bash
PATH=/Users/ssry/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:/Users/ssry/project/personal-work-console/.worktrees/codex/0005-ai-news-plugin/node_modules/.bin:$PATH vitest --run src/index.test.ts
```

结果：通过，`packages/workbench-core` 1 个测试文件、13 个测试全部通过。

```bash
PATH=/Users/ssry/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:/Users/ssry/project/personal-work-console/.worktrees/codex/0005-ai-news-plugin/node_modules/.bin:$PATH vitest --run src/plugins/ai-news/aiHotClient.test.ts src/plugins/ai-news/AiNewsPlugin.test.tsx
```

结果：通过，`apps/desktop` 2 个测试文件、26 个测试全部通过。

```bash
PATH=/Users/ssry/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:/Users/ssry/project/personal-work-console/.worktrees/codex/0005-ai-news-plugin/node_modules/.bin:$PATH vitest --run
```

结果：通过，`apps/desktop` 11 个测试文件、112 个测试全部通过。

```bash
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml --lib
```

结果：通过，Rust lib 10 个测试全部通过。

```bash
PATH=/Users/ssry/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:/Users/ssry/project/personal-work-console/.worktrees/codex/0005-ai-news-plugin/node_modules/.bin:$PATH tsc && PATH=/Users/ssry/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:/Users/ssry/project/personal-work-console/.worktrees/codex/0005-ai-news-plugin/node_modules/.bin:$PATH vite build
```

结果：通过，`tsc` 成功，`vite build` 成功生成 `dist/`。

## AIHot 页面/API 抽样

2026-07-13 主流程复核时，使用 `User-Agent: pwc-ai-news/0.1 (+https://aihot.virxact.com/)` 访问 AIHot API 和首页。

每日资讯请求参数：`since=2026-07-11T16:00:00.000Z`，API 返回 14 条。抽样两条：

1. `X：Tibo (@thsottiaux)` | `Codex与ChatGPT Work多项更新：取消5小时限制` | `2026-07-12T17:59:57.000Z` | `https://aihot.virxact.com/items/cmri4o4kx00qcbi3hqxj8rxqd`
2. `X：阿易 AI Notes (@AYi_AInotes)` | `腾讯混元发布Hy3模型：295B参数MoE架构，Agent向LLM定位，已集成微信服务10亿+用户` | `2026-07-12T16:24:32.000Z` | `https://aihot.virxact.com/items/cmri0lo1e00irbixecx7cj2f5`

首页服务端 HTML 包含上述两条的来源、标题和相对路径链接 `/items/cmri4o4kx00qcbi3hqxj8rxqd`、`/items/cmri0lo1e00irbixecx7cj2f5`。首页未直接包含完整绝对 permalink 字符串，运行时代码仍使用 API 返回的 AIHot 绝对 permalink。

热点资讯请求在本次复核时返回 0 条，因此没有可抽样热点。该结果属于外部服务当前数据状态，不影响本地分页、空状态和解码测试结论。

标题点击的真实外部打开动作未在自动化测试中执行，测试只覆盖 URL 白名单和命令构造路径，避免单测打开浏览器。

## 剩余风险

- Linux `xdg-open` 与 Windows `rundll32 url.dll,FileProtocolHandler` 路径未在本机真实环境手动验证；当前优先保证 macOS 构建路径和白名单逻辑。
- `reqwest` timeout 固定为 10 秒，没有做可配置项；这是本 change 的最小实现，未来只有在产品明确需要不同网络策略时再调整。
- AIHot 站点未来若调整 permalink host 或 API 字段，本地过滤会按当前白名单跳过不匹配条目，需要通过后续 change 更新。
