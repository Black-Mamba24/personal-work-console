# GitHub趋势插件实现验证记录

## 验证结论

- Change ID：`0007-github-trending-plugin`
- 验证日期：2026-07-15
- 状态：已实现并通过自动化、构建、真实 GitHub 页面抽样和对抗性审查；待用户验收。
- 本地验收准备：是。

GitHub趋势 已作为独立内置插件接入工作台，支持周榜/月榜切换、周期新增 star 数、仓库链接、DeepSeek 中文简介、README 兜底、北京时间天级完整缓存和插件面板内设置。配置与缓存保存在插件实例本地配置中，移除后恢复仍保留。本记录不代表用户已验收通过，也不触发迭代收口。

## 实现范围

- 新增 `github-trending` manifest、存储白名单和工作台渲染分支。
- 新增固定 GitHub Trending、README、DeepSeek 和仓库外链 Tauri 命令，不接受任意 URL、model 或 prompt。
- 新增严格 HTML 解析、README 最小清洗、批量翻译校验、单条失败回退和完整缓存门禁。
- 新增插件榜单视图、独立设置表单和只属于 GitHub趋势 的单项省略号菜单。
- 未修改健康提醒、JSON 工具、二维码生成器或 AI资讯 组件逻辑，未新增依赖。

## Focused Tests

当前运行环境没有可用 `npm` 命令，因此使用仓库已安装的同版本 `vitest` 直接执行各 workspace 脚本等价命令。

| 范围 | 结果 |
| --- | --- |
| `packages/plugin-contract/src/index.test.ts` | 1 个文件，5/5 通过 |
| `packages/storage/src/index.test.ts` | 1 个文件，11/11 通过 |
| `packages/workbench-core/src/index.test.ts` | 1 个文件，17/17 通过 |
| `githubTrendingClient.test.ts` | 1 个文件，22/22 通过 |
| `GitHubTrendingPlugin.test.tsx` | 1 个文件，11/11 通过 |
| `WorkbenchPage.test.tsx` | 1 个文件，52/52 通过 |
| `cargo test ... github_trending` | 8/8 通过，另有 30 个测试按过滤条件跳过 |

覆盖重点包括：页面顺序与周期 star 解析、README 只按需读取并去重、两榜单次翻译、150 字符上限、翻译缺失回退且不缓存、README 404/429 分流、当天 cache 零请求、聚焦请求合并、无定时刷新、无刷新按钮和分页、密码输入、菜单隔离，以及配置与布局的移除恢复。

## 完整验证链

```bash
../../node_modules/.bin/vitest run
```

结果：`apps/desktop` 14 个测试文件、180/180 通过。三个共享包的完整测试已在 focused 阶段分别以 5/5、11/11、17/17 通过。

```bash
../../node_modules/.bin/tsc && ../../node_modules/.bin/vite build
```

结果：通过。Vite 转换 1893 个模块，生成 `dist/index.html`、23.62 kB CSS 和 486.60 kB JavaScript 产物。

```bash
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml
cargo fmt --manifest-path apps/desktop/src-tauri/Cargo.toml -- --check
```

结果：Rust 38/38 通过，doc tests 无失败；格式检查通过。

```bash
../../node_modules/.bin/tauri build --config '{"build":{"beforeBuildCommand":""}}'
```

结果：通过。前端已在上一条命令中完成生产构建，因此仅覆盖运行环境缺失 `npm` 的 `beforeBuildCommand`；Tauri release build 生成：

`/Users/ssry/project/personal-work-console/apps/desktop/src-tauri/target/release/bundle/macos/花生桌面.app`

## 真实 GitHub 页面抽样

2026-07-15 使用固定 `User-Agent: PersonalWorkConsole/0.1.0` 实时读取 weekly 与 monthly 页面，再分别用页面 DOM 和当前 `parseGithubTrendingHtml` 解析器核对前两条。

| 周期 | 页面/解析数量 | 抽样结果 |
| --- | --- | --- |
| weekly | 21/21 | `wonderwhy-er/DesktopCommanderMCP`，本周新增 2,009 stars；`google-labs-code/stitch-skills`，本周新增 975 stars |
| monthly | 20/20 | `calesthio/OpenMontage`，本月新增 33,860 stars；`DeusData/codebase-memory-mcp`，本月新增 28,030 stars |

四条样本的页面顺序、`owner/repository`、周期 star 数和 `https://github.com/<owner>/<repository>` 链接均一致。真实外链打开动作未执行；自动化和 Rust 测试已覆盖仓库 URL 白名单与调用路径。

## DeepSeek 验证边界

本次没有可用的真实 DeepSeek API Key，因此以下项目标记为未验证：

- 真实 DeepSeek V4 请求与中文输出质量。
- 真实 README 项目简介是否稳定排除安装、命令、配置、部署、Badge、目录、贡献、许可证、赞助和版本日志。
- 真实成功请求后，同日在原生应用重新聚焦的远程请求计数。

自动化已验证固定模型请求、`DeepSeek V4` 显示名、密码输入、Key 不进入请求 body/错误文本、中文结果校验、150 字符上限、README 清洗、当天 cache 零请求，以及清空 Key 后保留旧 cache。真实 Key 不可用不影响自动化和构建结论，但仍是用户验收前的剩余风险。

## 对抗性审查

- `git diff --name-only main -- apps/desktop/src/plugins/health apps/desktop/src/plugins/json apps/desktop/src/plugins/qr apps/desktop/src/plugins/ai-news` 无输出，现有四个插件组件未修改。
- 依赖清单与 lockfile 对 `main` 无差异，没有新增前端或 Rust 依赖。
- Key 样式扫描无命中；新增代码无 `console`、`println!`、`dbg!`、`localStorage`、`sessionStorage` 或 Keychain 路径。
- GitHub趋势 生产代码无 `setInterval`、手动刷新、分页、`dangerouslySetInnerHTML`、可配置 Base URL、model URL 或任意外部 URL 代理。
- 数据来源仍是 GitHub Trending weekly/monthly 页面，不使用 Search API、累计 star 数或本地重排。
- weekly 与 monthly 同批获取；任一周期、README 兜底或待翻译项不完整时 `cache=null`，但成功条目继续展示回退文案。
- Trending 简介优先；只有简介缺失才读取 README，重复仓库只读取和翻译一次。
- 只有 GitHub趋势 恢复省略号菜单；锁定和移除仍是直接操作。
- 远程 HTML 只经 `DOMParser` 提取文本，不注入页面。

结论：未发现 Critical、Important 或 Minor 级阻断项，当前实现可进入本地用户验收。

## 剩余风险

- GitHub Trending 是 HTML 页面而非稳定 API；页面结构变化会触发严格失败并拒绝缓存，需要后续 change 更新解析器。
- GitHub README 使用匿名公开 API，受匿名限额影响；临时错误会显示 `暂无简介` 并禁止缓存，因此下次聚焦仍会重试。
- API Key 按用户确认明文保存在本机 `app-state.json`，拥有该文件读取权限的人可以看到 Key。
- 真实 DeepSeek 翻译端到端和真实简介质量尚未验证，需在用户本机设置表单中完成。
