# AI资讯插件与 README 更新验收记录

## 验收结论

- Change ID：`0005-ai-news-plugin-and-readme-refresh`
- 状态：已实现；2026-07-14 用户验收通过。
- 验收日期：2026-07-14

当前实现保持插件 ID `ai-news` 和插件名称 `AI资讯`，AIHot 数据仍只保存在插件运行期内存中，不写入 `AppState`。自动验证、对抗性审查和本地部署均已完成；用户于 2026-07-14 确认全部验收通过，并批准提交、合入 `main` 和推送。本次未修改健康提醒、JSON 工具、二维码生成器组件逻辑。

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
10. 同步已批准 spec 的 Tauri 命令边界，只保留 selected items 固定网络获取命令和一个受 host 白名单限制的外链打开命令。
11. 2026-07-13 实测 `/api/public/hot-topics` 返回空结果后，热点改为读取最近 7 个北京时间自然日的 selected items 全部 cursor 页面，按有限 `score` 稳定倒排取前 10 条。
12. 热点结果固定最多 10 条并移除本地分页；`每日资讯` 与 `热点资讯` 改为和二维码插件“生成/解码”一致的一体式分段控件。
13. 手动刷新按钮改为 lucide `RefreshCw` 图标，并保留 `aria-label="刷新AI资讯"` 和同名 `title`。
14. 对抗性审查补充重复 `nextCursor` 守卫，避免异常响应导致无限翻页；复核结论为 `Ready for local acceptance: Yes`。

## 测试命令

以下命令均在 `/Users/ssry/project/personal-work-console/.worktrees/codex/0005-ai-news-plugin` 下执行；包级 `vitest` 命令分别进入对应 package 目录执行。

```bash
PATH=/Users/ssry/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:/Users/ssry/project/personal-work-console/.worktrees/codex/0005-ai-news-plugin/node_modules/.bin:$PATH vitest --run src/index.test.ts
```

结果：通过，`packages/plugin-contract` 1 个测试文件、4 个测试全部通过。

```bash
PATH=/Users/ssry/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:/Users/ssry/project/personal-work-console/.worktrees/codex/0005-ai-news-plugin/node_modules/.bin:$PATH vitest --run src/index.test.ts
```

结果：通过，`packages/storage` 1 个测试文件、10 个测试全部通过。

```bash
PATH=/Users/ssry/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:/Users/ssry/project/personal-work-console/.worktrees/codex/0005-ai-news-plugin/node_modules/.bin:$PATH vitest --run src/index.test.ts
```

结果：通过，`packages/workbench-core` 1 个测试文件、17 个测试全部通过。

```bash
PATH=/Users/ssry/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:/Users/ssry/project/personal-work-console/.worktrees/codex/0005-ai-news-plugin/node_modules/.bin:$PATH vitest --run src/plugins/ai-news/aiHotClient.test.ts src/plugins/ai-news/AiNewsPlugin.test.tsx
```

结果：通过，`apps/desktop` 2 个 AI资讯测试文件、29 个测试全部通过。

```bash
PATH=/Users/ssry/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:/Users/ssry/project/personal-work-console/.worktrees/codex/0005-ai-news-plugin/node_modules/.bin:$PATH vitest --run
```

结果：通过，`apps/desktop` 12 个测试文件、138 个测试全部通过。

```bash
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml --lib
```

结果：通过，Rust lib 30 个测试全部通过。

```bash
PATH=/Users/ssry/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:/Users/ssry/project/personal-work-console/.worktrees/codex/0005-ai-news-plugin/node_modules/.bin:$PATH tsc && PATH=/Users/ssry/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:/Users/ssry/project/personal-work-console/.worktrees/codex/0005-ai-news-plugin/node_modules/.bin:$PATH vite build
```

结果：通过，`tsc` 成功，`vite build` 成功生成 `dist/`。

```bash
PATH=/tmp/pwc-0005-current-bin:/Users/ssry/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:$PATH ../../node_modules/.bin/tauri build
./scripts/install-local-macos.sh
```

结果：通过，release 构建生成 `花生桌面.app`，并覆盖安装到 `/Applications/花生桌面.app`。构建产物和安装二进制 SHA-256 均为 `99361858a74489bb327240ba1d7bdd38bc6efacdfefae9fc24dca637e75b25d6`；bundle ID 为 `com.peanutdesktop.desktop`，安装进程已启动。

## AIHot 页面/API 抽样

2026-07-13 主流程复核时，使用 `User-Agent: pwc-ai-news/0.1 (+https://aihot.virxact.com/)` 访问 AIHot API 和首页。

每日资讯请求参数：`since=2026-07-11T16:00:00.000Z`，API 返回 14 条。抽样两条：

1. `X：Tibo (@thsottiaux)` | `Codex与ChatGPT Work多项更新：取消5小时限制` | `2026-07-12T17:59:57.000Z` | `https://aihot.virxact.com/items/cmri4o4kx00qcbi3hqxj8rxqd`
2. `X：阿易 AI Notes (@AYi_AInotes)` | `腾讯混元发布Hy3模型：295B参数MoE架构，Agent向LLM定位，已集成微信服务10亿+用户` | `2026-07-12T16:24:32.000Z` | `https://aihot.virxact.com/items/cmri0lo1e00irbixecx7cj2f5`

首页服务端 HTML 包含上述两条的来源、标题和相对路径链接 `/items/cmri4o4kx00qcbi3hqxj8rxqd`、`/items/cmri0lo1e00irbixecx7cj2f5`。首页未直接包含完整绝对 permalink 字符串，运行时代码仍使用 API 返回的 AIHot 绝对 permalink。

`/api/public/hot-topics` 在本次复核时返回 0 条，因此按已批准修订改查 selected items 最近 7 个北京时间自然日窗口。实时读取 2 页共 133 条；全量按 `score` 倒排后的榜首为：

1. `公众号：数字生命卡兹克` | `xAI 官方 Grok CLI 被曝静默上传整个代码库及用户密钥` | `score: 86` | `2026-07-13T00:05:00.000Z` | `https://aihot.virxact.com/items/cmriguktg00arbijpt0l7c2vh`

AIHot 首页服务端 HTML 同时包含该条目的出处、标题、分数和站内链接，API 与页面样本一致。

标题点击的真实外部打开动作未在自动化测试中执行，测试只覆盖 URL 白名单和命令构造路径，避免单测打开浏览器。

## 剩余风险

- Linux `xdg-open` 与 Windows `rundll32 url.dll,FileProtocolHandler` 路径未在本机真实环境手动验证；当前优先保证 macOS 构建路径和白名单逻辑。
- `reqwest` timeout 固定为 10 秒，没有做可配置项；这是本 change 的最小实现，未来只有在产品明确需要不同网络策略时再调整。
- AIHot 站点未来若调整 permalink host 或 API 字段，本地过滤会按当前白名单跳过不匹配条目，需要通过后续 change 更新。

## 2026-07-13 Task 8 尺寸边界修订证据

本次复审仅补齐 AI资讯卡片尺寸边界的验收记录，不改变代码或其他插件文件。

- AI资讯 manifest 为 `defaultW=6/defaultH=5/minW=4/minH=3/maxW=12/maxH=8`。
- RED 证据：`plugin-contract` 旧 `minH=4/maxW=8`，导致 4 个测试中 1 个失败；`storage` 旧约束未同步，导致 10 个测试中 1 个失败。
- GREEN 证据：`plugin-contract`、`storage`、`workbench-core` 共 `31/31` 通过；桌面端 `12` 个测试文件、`138/138` 通过；Rust lib `30/30` 通过；TypeScript、`cargo fmt`、Vite 构建和 Tauri release build 均通过。
- 对真实本地 `app-state.json` 执行 `decodeAppState` 后，顶层 `layout` 与 `lastLayout` 都保留 `x=0,y=4,w=8,h=4,minW=4,maxH=8,locked=false`，并同步为 `minH=3,maxW=12`。原文件未因读取被覆盖。
- 构建包和 `/Applications/花生桌面.app` 二进制 SHA-256 均为 `f185aa38e053178624efdfc8b5ac370f52c7b20f5ada5584ccb65bc29057ce7c`。
- bundle id 为 `com.peanutdesktop.desktop`；运行进程为 `/Applications/花生桌面.app/Contents/MacOS/personal-work-console`。
- 插件隔离命令无输出、退出码为 `1`，说明 `health`、`json`、`qr` 组件文件未修改。

验收结论：用户于 2026-07-14 确认包含 `h=3/w=12` 尺寸边界在内的 Change 0005 全部验收通过，该剩余项已关闭。

## 2026-07-14 Task 9 `hasNext` 严格校验复审证据

本次复审仅补录 Task 9 已由主会话完成的自动化验证、release 构建、本地重装和证据复核，不修改代码、其他文档或插件文件。

- 根因与 RED：热点分页原先将缺失或非法类型的 `hasNext` 静默当成 `false`。新增“缺失”和“字符串”两个用例后，AIHot client 16 个测试中 2 个失败、14 个通过，失败原因均为 promise resolved `[]` instead of rejecting。
- GREEN：AIHot client targeted 测试 `16/16` 通过；桌面端全量测试 12 个测试文件、`140/140` 通过；TypeScript 检查通过。
- Tauri release build 通过，Vite 产物包含 `index-RA9bq3ju.js`；已运行 `./scripts/install-local-macos.sh`，并打开 `/Applications/花生桌面.app`。
- 构建二进制与安装二进制 SHA-256 均为 `06d1dd6b2b4fe49951aad37d637546d709bdd4560b982d2a860284b99691957b`。
- bundle id 为 `com.peanutdesktop.desktop`；当前进程路径为 `/Applications/花生桌面.app/Contents/MacOS/personal-work-console`。
- 对真实本地 `app-state.json` 执行 `decodeAppState` 后，顶层 `layout` 与实例 `lastLayout` 都保留 `x=0,y=4,w=8,h=4,minW=4,maxH=8,locked=false`，同时规范化为 `minH=3,maxW=12`。
- 插件隔离命令无输出、退出码为 `1`；文档更新后的 `git diff --check` 退出码为 `0`。
- 严格 `hasNext` 审查修复已实现：字段缺失或不是布尔值时拒绝响应，合法 `false` 正常结束，合法 `true` 继续沿用既有 `nextCursor` 缺失与重复校验。
- 最终只读复审的 Critical、Important、Minor 均为零，结论为 `Ready for local acceptance: Yes`。

复审结论：Task 9 的自动化、构建、安装与证据复核已完成；用户于 2026-07-14 确认 Change 0005 全部验收通过。
