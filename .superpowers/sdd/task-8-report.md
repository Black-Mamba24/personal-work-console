# Task 8 执行报告

状态：DONE

## 修改文件

- `packages/plugin-contract/src/index.ts`
- `packages/plugin-contract/src/index.test.ts`
- `packages/storage/src/index.ts`
- `packages/storage/src/index.test.ts`

未修改其他已有 0005 变更、文档或其他插件组件。

## RED

原始简报命令：

```bash
npm run test --workspace @pwc/plugin-contract
npm run test --workspace @pwc/storage
```

失败原因：当前环境没有 `npm`，命令直接报 `zsh: command not found: npm`，未进入测试运行器。

使用仓库已安装的 Node + Vitest 等价入口完成实际 RED：

```bash
/Users/ssry/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node node_modules/vitest/vitest.mjs run packages/plugin-contract/src/index.test.ts
/Users/ssry/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node node_modules/vitest/vitest.mjs run packages/storage/src/index.test.ts
```

结果：plugin-contract 4 个测试中 1 个失败，收到旧 `minH: 4`、`maxW: 8`；storage 10 个测试中 1 个失败，旧 AI资讯布局未同步边界。失败均为预期行为缺失。

## GREEN

实现后运行：

```bash
/Users/ssry/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node node_modules/vitest/vitest.mjs run packages/plugin-contract/src/index.test.ts
/Users/ssry/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node node_modules/vitest/vitest.mjs run packages/storage/src/index.test.ts
/Users/ssry/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node node_modules/vitest/vitest.mjs run packages/workbench-core/src/index.test.ts
```

结果：plugin-contract 4/4、storage 10/10、workbench-core 17/17，通过。

按各 workspace 实际目录运行全量测试：桌面 12 个测试文件、138 个测试通过；三个 packages 合计 31 个测试通过，共 169 个测试通过。

桌面构建验证：TypeScript 检查和 Vite build 均通过。

## 自审

- AI资讯 manifest 精确更新为 `defaultW: 6, defaultH: 5, minW: 4, minH: 3, maxW: 12, maxH: 8`。
- `decodeAppState` 只对 AI资讯同步 `minH` 和 `maxW`，保留其他布局字段；顶层 `layout` 与实例 `lastLayout` 均覆盖。
- JSON 工具布局保持不变，插件隔离检查未发现 health/json/qr 组件被修改。
- `git diff --check` 通过。
- 未执行 `git add`、commit、push 或 merge。

## 顾虑

环境缺少 npm，因此简报中的 npm 命令无法直接执行；已使用同一仓库依赖和 Node runtime 的直接 Vitest 入口完成等价验证。未执行本地 macOS 安装和启动验收，因为用户限定写入范围且本任务只涉及契约与存储层。

## 2026-07-13 复审修复报告

本次仅补齐 Task 8 验收记录和证据，未修改代码、其他文档或插件文件，未执行 `git add`、commit、push 或 merge。

- AI资讯 manifest 为 `defaultW=6/defaultH=5/minW=4/minH=3/maxW=12/maxH=8`。
- RED：`plugin-contract` 旧 `minH=4/maxW=8` 导致 `1/4` 失败；`storage` 旧约束未同步导致 `1/10` 失败。
- GREEN：`plugin-contract/storage/workbench-core` 共 `31/31`；桌面端 `12` 文件 `138/138`；Rust lib `30/30`；TypeScript、`cargo fmt`、Vite 和 Tauri release build 均通过。
- 对真实本地 `app-state.json` 执行 `decodeAppState` 后，顶层 `layout` 与 `lastLayout` 都保留 `x=0,y=4,w=8,h=4,minW=4,maxH=8,locked=false`，并同步 `minH=3,maxW=12`；原文件未因读取被覆盖。
- 构建包和 `/Applications/花生桌面.app` 二进制 SHA-256 均为 `f185aa38e053178624efdfc8b5ac370f52c7b20f5ada5584ccb65bc29057ce7c`。
- bundle id：`com.peanutdesktop.desktop`；运行进程：`/Applications/花生桌面.app/Contents/MacOS/personal-work-console`。
- 插件隔离命令无输出、退出码 `1`，说明 `health/json/qr` 组件文件未修改。

复审命令与结果：

```bash
/Users/ssry/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node node_modules/vitest/vitest.mjs run packages/plugin-contract/src/index.test.ts packages/storage/src/index.test.ts packages/workbench-core/src/index.test.ts
PATH=/Users/ssry/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:$PATH ../../node_modules/.bin/tsc --noEmit
PATH=/Users/ssry/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:$PATH ../../node_modules/.bin/vitest --run
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml --lib
cd apps/desktop/src-tauri && cargo fmt -- --check
cd apps/desktop
PATH=/tmp/pwc-0005-current-bin:/Users/ssry/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:$PATH \
../../node_modules/.bin/tauri build
cd ../..
./scripts/install-local-macos.sh
git diff --name-only | rg '^apps/desktop/src/plugins/(health|json|qr)/'
git diff --check
```

结果：包级测试共 `31/31`，桌面端 `12` 文件 `138/138`，Rust lib `30/30`，TypeScript、`cargo fmt`、Vite 和 Tauri release build 均通过；安装包与 `/Applications/花生桌面.app` 二进制 SHA-256 均为 `f185aa38e053178624efdfc8b5ac370f52c7b20f5ada5584ccb65bc29057ce7c`；插件隔离命令无输出、退出码为 `1`；`git diff --check` 通过。

验收结论：用户于 2026-07-14 确认包含 `h=3/w=12` 尺寸边界在内的 Change 0005 全部验收通过，该剩余项已关闭。
