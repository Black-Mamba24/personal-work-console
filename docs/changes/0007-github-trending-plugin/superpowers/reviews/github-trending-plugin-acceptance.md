# GitHub趋势插件实现验证记录

## 验证结论

- Change ID：`0007-github-trending-plugin`
- 验证日期：2026-07-17
- 状态：已实现；2026-07-17 用户验收通过。
- 用户验收：通过。

GitHub趋势 已作为独立内置插件接入工作台，支持周榜/月榜切换、周期新增 star 数、仓库链接、可选 DeepSeek 中文简介、无 Key 英文原文、README 兜底、北京时间天级完整缓存和插件面板内设置。配置与缓存保存在插件实例本地配置中，移除后恢复仍保留。用户已确认本次迭代验证 OK，本记录作为 Change 0007 的验收与收口证据。

## 实现范围

- 新增 `github-trending` manifest、存储白名单和工作台渲染分支。
- 新增固定 GitHub Trending、README、DeepSeek 和仓库外链 Tauri 命令，不接受任意 URL、model 或 prompt。
- 新增严格 HTML 解析、README 最小清洗、批量翻译校验、单条失败回退和完整缓存门禁。
- 新增插件榜单视图、独立设置表单和只属于 GitHub趋势 的单项省略号菜单。
- 验收反馈修复中为 `reqwest` 启用 gzip 响应解压，修复 Trending 大页面在 15 秒超时内无法读完的问题。
- 设置页增加只显示长度的 Key 字符数反馈；工作台改用 `react-grid-layout/legacy`，使既有标题区拖动 selector 真正生效。
- API Key 保存后的连续状态更新改为基于 `appStateRef.current` 最新快照计算，修复紧邻布局保存把完整明文 Key 覆盖回旧值的问题。
- Trending 简介超过 150 个字符时改读 README 交给 DeepSeek 总结；翻译失败或模型输出过长时完整回退规范化原简介，不再硬截断，并继续禁止缓存半成品。
- API Key 改为可选；无 Key 时跳过 README 与 DeepSeek，展示完整 Trending 原文或 `暂无简介`，两榜完整结果缓存一个北京时间自然日。
- API Key 新增、删除或更换时立即清空旧缓存并联网刷新；保存相同 Key 时继续复用当天缓存。
- 对抗性审查补齐健康提醒相邻保存竞态：所有会写完整 AppState 的处理器都从 `appStateRef.current` 读取最新快照，避免刚更新的 Key/cache 被旧闭包回滚。
- 中文模式的模型结果与已落盘 cache 统一要求中日韩统一表意文字占字母/数字字符至少 20%，拒绝英文 cache 和只夹杂零星汉字的大段英文。
- 工作台 sticky 标题栏改为贴合滚动视口顶部，原有桌面 24px、窄屏 16px 顶部视觉间距由标题栏自身的不透明背景承担，卡片上滑时不会进入标题上方或背后。
- 未修改健康提醒、JSON 工具、二维码生成器或 AI资讯 组件内部逻辑；未新增顶层依赖，gzip feature 在 Cargo.lock 中增加 3 个传递依赖。

## Focused Tests

当前运行环境没有可用 `npm` 命令，因此使用仓库已安装的同版本 `vitest` 直接执行各 workspace 脚本等价命令。

| 范围 | 结果 |
| --- | --- |
| `packages/plugin-contract/src/index.test.ts` | 1 个文件，5/5 通过 |
| `packages/storage/src/index.test.ts` | 1 个文件，11/11 通过 |
| `packages/workbench-core/src/index.test.ts` | 1 个文件，17/17 通过 |
| `githubTrendingClient.test.ts` | 1 个文件，28/28 通过 |
| `GitHubTrendingPlugin.test.tsx` | 1 个文件，14/14 通过 |
| `WorkbenchPage.test.tsx` | 1 个文件，55/55 通过 |
| `cargo test ... github_trending` | 8/8 默认测试通过；1 个真实联网冒烟测试默认忽略、单独执行通过 |

覆盖重点包括：页面顺序与周期 star 解析、空或过长简介按需读取 README 并去重、两榜单次翻译、过长或中文占比过低的模型结果拒绝、中文模式拒绝英文 cache、翻译缺失完整回退且不缓存、无 Key 跳过 README/DeepSeek 并缓存完整英文原文、API Key 新增/删除/更换使旧缓存失效、相同 Key 继续命中当天缓存、README 404/429 分流、聚焦请求合并、无定时刷新、无刷新按钮和分页、密码输入与实时字符数、完整明文 Key 在连续布局或健康提醒保存中不丢失、菜单隔离、标题区拖动入口、工作台 sticky 顶部边界，以及配置与布局的移除恢复。

## 完整验证链

```bash
/Users/ssry/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node \
  ../../node_modules/vitest/vitest.mjs run
```

结果：`apps/desktop` 14 个测试文件、192/192 通过。三个共享包的完整测试已在 focused 阶段分别以 5/5、11/11、17/17 通过。

```bash
/Users/ssry/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node \
  ../../node_modules/typescript/bin/tsc
/Users/ssry/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node \
  node_modules/vite/bin/vite.js build
```

结果：通过。Vite 8.1.4 转换 1844 个模块，生成 `dist/index.html`、23.55 kB CSS 和 487.05 kB JavaScript 产物。

```bash
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml
cargo fmt --manifest-path apps/desktop/src-tauri/Cargo.toml -- --check
```

结果：Rust 38/38 默认测试通过，1 个真实 GitHub 联网测试按设计默认忽略，doc tests 无失败；格式检查通过。单独执行该联网测试时，weekly 与 monthly 均在同一次测试中成功读取，耗时 4.99 秒。

```bash
/Users/ssry/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node \
  ../../node_modules/@tauri-apps/cli/tauri.js build \
  --config '{"build":{"beforeBuildCommand":""}}'
```

结果：通过。前端已在上一条命令中完成生产构建，因此仅覆盖运行环境缺失 `npm` 的 `beforeBuildCommand`；Tauri release build 生成：

`/Users/ssry/project/personal-work-console/apps/desktop/src-tauri/target/release/bundle/macos/花生桌面.app`

## 本地部署与桌面实机

- 使用 `scripts/install-local-macos.sh` 替换并打开 `/Applications/花生桌面.app`，进程从该安装路径运行。
- 安装包与 `/Applications` 内可执行文件 SHA-256 均为 `dac80b5815ad24d718170e4e8775c57afff13f43141bc9d2f03fc2e0b66b7acd`，bundle id 为 `com.peanutdesktop.desktop`。
- 本次安装前后 `app-state.json` SHA-256 均为 `7782af302f4098879205bc0844383c27694b7de323e85fc79f8ad229449858c2`，部署本身未覆盖现有 API Key、缓存或布局配置。
- `/Applications/花生桌面.app/Contents/MacOS/personal-work-console` 已从安装路径运行。
- 内容空白区拖动测试前后状态文件 SHA-256 均为 `d7f462ed4516481c731bd4bd8f712e0ee054dc59ac6b77d529d2d95bd5dc3a4b`，未产生布局保存。
- 原生窗口连续向下翻页后，标题栏仍固定在视口顶部；标题上方保持不透明背景，插件卡片的可见上边界位于标题栏下方，没有再进入截图中的遮挡区域。

## 真实 GitHub 页面抽样

2026-07-15 使用固定 `User-Agent: PersonalWorkConsole/0.1.0` 实时读取 weekly 与 monthly 页面，再分别用页面 DOM 和当前 `parseGithubTrendingHtml` 解析器核对前两条。

| 周期 | 页面/解析数量 | 抽样结果 |
| --- | --- | --- |
| weekly | 21/21 | `wonderwhy-er/DesktopCommanderMCP`，本周新增 2,009 stars；`google-labs-code/stitch-skills`，本周新增 975 stars |
| monthly | 20/20 | `calesthio/OpenMontage`，本月新增 33,860 stars；`DeusData/codebase-memory-mcp`，本月新增 28,030 stars |

四条样本的页面顺序、`owner/repository`、周期 star 数和 `https://github.com/<owner>/<repository>` 链接均一致。真实外链打开动作未执行；自动化和 Rust 测试已覆盖仓库 URL 白名单与调用路径。

2026-07-16 进一步直接调用应用实际的 Rust `fetch_github_trending` 路径。修复前请求稳定在 15.01 秒失败，错误链为 `Decode -> Body -> TimedOut`；同机 `curl --compressed` 明显快于未压缩响应。为 `reqwest` 启用 gzip 后，weekly 与 monthly 实际传输均成功，桌面应用随后展示 GitHub 周榜，证明失败点位于 HTTP 正文传输而非 HTML 解析器。

## DeepSeek 实机验证

用户在修复后的设置表单中重新录入有效 Key 后，在不输出 Key 内容的前提下完成以下验证：

- `app-state.json` 中插件配置的 Key 长度为 35，具有 `sk-` 前缀，不是掩码字符；随后发生的刷新与缓存保存没有把它覆盖回旧值。
- DeepSeek `/models` 鉴权返回 HTTP 200，账号可用模型列表包含 `deepseek-v4-flash`。
- 使用与应用相同 model、thinking、JSON output 和 Chat Completions endpoint 的最小请求返回 HTTP 200，响应 content 可解析为约定 JSON。
- 原生应用成功生成 2026-07-16 当天完整缓存：周榜 20 条、月榜 21 条，共 41 条；41/41 条简介均包含中文，最长 77 个 Unicode 字符，无空简介、无超过 150 字符结果。新中文占比门槛复核为 41/41 通过，最低占比 40%。
- 用户在桌面应用中确认榜单已翻译为中文。

自动化同时验证固定模型请求、完整假 Key 原样进入 `Authorization: Bearer ...`、`DeepSeek V4` 显示名、密码输入与字符计数、Key 不进入请求 body/错误文本、中文结果校验、过长模型结果拒绝、README 清洗、无 Key 英文日缓存、API Key 新增/删除/更换后旧缓存失效，以及保存相同 Key 继续命中当天缓存。新增竞态回归测试先稳定复现“完整 Key 保存后被同一事件周期的旧布局状态覆盖”，再验证所有工作台状态变换改用最新 ref 后最终保存完整明文 Key。

## 对抗性审查

- `git diff --name-only main -- apps/desktop/src/plugins/health apps/desktop/src/plugins/json apps/desktop/src/plugins/qr apps/desktop/src/plugins/ai-news` 无输出，现有四个插件组件未修改。
- 前端依赖无变化；Rust 只为已有 `reqwest` 打开 gzip feature，新增的 `async-compression`、`compression-codecs`、`compression-core` 均为该 feature 的传递依赖。
- Key 样式扫描无命中；新增代码无 `console`、`println!`、`dbg!`、`localStorage`、`sessionStorage` 或 Keychain 路径。
- GitHub趋势 生产代码无 `setInterval`、手动刷新、分页、`dangerouslySetInnerHTML`、可配置 Base URL、model URL 或任意外部 URL 代理。
- 数据来源仍是 GitHub Trending weekly/monthly 页面，不使用 Search API、累计 star 数或本地重排。
- weekly 与 monthly 同批获取；任一周期、README 兜底或待翻译项不完整时 `cache=null`，但成功条目继续展示回退文案。
- 无 Key 模式不建立 README target、不调用 DeepSeek；两榜完整原文可直接形成当天 cache。API Key 任意实际值变化都会先持久化 `cache=null` 并立即联网，失败后后续聚焦继续重试。
- 中文模式在模型响应和 cache 解码两处复用同一 20% 中文内容占比门槛；全英文 cache 与只夹杂一个汉字的大段英文都会被拒绝。
- 不超过 150 字符的 Trending 简介优先；简介为空或过长才读取 README，重复仓库只读取和翻译一次。
- DeepSeek 输出超过 150 个 Unicode 字符时整条判为无效，不截取后冒充成功；有原始 Trending 简介时完整回退规范化原文，并保持 `cache=null`。
- 工作台通用状态变换从 `appStateRef.current` 读取最新快照；定向红测分别证明布局保存和健康提醒保存中的旧闭包会覆盖完整 Key，修复后两类连续状态保存都保留最新明文 Key/cache。
- 只有 GitHub趋势 恢复省略号菜单；锁定和移除仍是直接操作。
- 远程 HTML 只经 `DOMParser` 提取文本，不注入页面。
- `react-grid-layout 2.2.3` 默认入口使用 v2 组合式配置，原有扁平 `draggableHandle` 会被忽略；切换官方 legacy 兼容入口后，定向测试确认标题区 selector 生效。桌面实机从未锁定卡片内容空白区拖动约 200×100 点，状态文件与拖动前备份哈希一致，没有移动卡片或新增布局保存。
- 工作台标题栏仍使用原有 sticky 与 z-index，只把 `top` 改为 0，并把外层顶部 padding 等量移入标题栏；没有新增滚动监听、额外滚动容器，也没有修改网格坐标、拖拽约束或持久化数据。

结论：未发现 Critical、Important 或 Minor 级阻断项；用户已于 2026-07-17 验收通过，Change 0007 可以收口。

## 剩余风险

- GitHub Trending 是 HTML 页面而非稳定 API；页面结构变化会触发严格失败并拒绝缓存，需要后续 change 更新解析器。
- GitHub README 使用匿名公开 API，受匿名限额影响；临时错误会回退原始 Trending 简介或 `暂无简介` 并禁止缓存，因此下次聚焦仍会重试。
- API Key 按用户确认明文保存在本机 `app-state.json`，拥有该文件读取权限的人可以看到 Key。
- README 内容质量仍依赖模型对当天仓库文档的理解；当前 41 条真实结果已满足中文和长度门禁，后续页面内容变化仍需通过抽样验收发现语义质量问题。
