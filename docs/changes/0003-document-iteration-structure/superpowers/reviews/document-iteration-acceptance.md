# Change 0003 文档迭代目录验收记录

## 结构验证

- `find docs -maxdepth 2 -mindepth 1 -print | sort`：exit 0；输出仅包含 `docs/README.md`、`docs/changes` 和三个 change 目录，`docs/` 顶层没有第二份 PRD 或 spec。
- `rg --files docs/changes | sort`：exit 0；输出 26 个文件。
- 使用 Python 标准库按预期清单检查三个 change：exit 0。每个 change 均有 README、`mvp-prd.md`、三个插件 PRD，以及归属于该 change 的实际 spec、plan、review；Change 0003 另有文档治理 PRD。
- `test ! -d docs/prd && test ! -d docs/plugins && test ! -d docs/superpowers`：exit 0；旧顶层分类目录均不存在。

## PRD 快照验证

- `find docs/changes -path '*/prd/*' -type l -print`：exit 0，无输出，PRD 快照中没有符号链接。
- 使用 Python 3.9 标准库 `os.lstat()` 检查文件类型、`st_nlink`、设备号和 inode：exit 0。三份 `mvp-prd.md`、九份插件 PRD 和 Change 0003 的文档治理 PRD共 13 个 Markdown 均为普通文件、非符号链接且 `st_nlink=1`；四组产品 PRD 在三个 change 间的 inode 均不同，没有 hardlink。
- `diff -qr docs/changes/0001-mvp/prd/plugins docs/changes/0002-native-reliability-hardening/prd/plugins`：exit 0，无输出。
- `diff -U0 docs/changes/0002-native-reliability-hardening/prd/mvp-prd.md docs/changes/0003-document-iteration-structure/prd/mvp-prd.md`：exit 1（预期存在差异）；输出只有第 10 行一个 hunk，唯一内容差异是把基础技术设计从“父迭代 Change 0001”准确说明为“父链中的 Change 0001”。
- `cmp -s <(sed -n '12,$p' docs/changes/0002-native-reliability-hardening/prd/mvp-prd.md) <(sed -n '12,$p' docs/changes/0003-document-iteration-structure/prd/mvp-prd.md)`：exit 0，产品需求正文逐字节相同。
- `find docs/changes/0003-document-iteration-structure/prd/plugins -maxdepth 1 -type f -name '*.md' | wc -l`：exit 0，输出 `3`；`diff -qr docs/changes/0002-native-reliability-hardening/prd/plugins docs/changes/0003-document-iteration-structure/prd/plugins`：exit 0，无输出。Change 0002 与 Change 0003 的插件 PRD 3/3 byte-identical。

## 路径与链接验证

- 使用 Python 标准库扫描 Git 已跟踪或未忽略的活动 Markdown 中相对 `.md` 链接：exit 0；检查 33 个 Markdown 文件、36 个本地链接，断链 0。
- `rg -l 'docs/(prd|plugins|superpowers)' AGENTS.md README.md docs --glob '*.md' | sort` 与精确白名单比较：exit 0。旧路径只在文档治理 PRD、spec、plan 中作为三份迁移来源映射出现；本验收记录仅因记录该验证命令而命中。除此之外没有旧活动路径。
- `AGENTS.md` 与 `docs/README.md` 的当前产品 PRD 指针指向 Change 0003；历史 MVP 和原生可靠性 SDD 产物分别归属于 Change 0001、Change 0002。

## 范围验证

- `git diff --name-only 060a70b | rg -v '^(docs/|AGENTS\.md$|README\.md$)' || true`：无输出；迁移范围只包含 `docs/**`、`AGENTS.md`、根 `README.md`。
- `git diff --name-only 060a70b -- apps packages prototypes package.json package-lock.json`：exit 0，无输出；产品代码、原型、依赖清单和锁文件零变化。
- `git ls-files | rg '^\.codegraph/' || true`：无输出，`.codegraph/` 跟踪文件为 0。
- `git diff --check`：无输出。
- Task 5 提交前 `git status --short --untracked-files=all`：只包含本验收记录、Change 0003 README 和经控制器授权同步状态的 `docs/README.md` 三个文件。

## 对抗性审查

- 尝试以缺失文件证明“完整 PRD 快照”不成立：逐 change 精确清单检查确认每个 change 均包含 `mvp-prd.md` 与三个插件 PRD；Change 0003 的治理 PRD 不替代完整产品 PRD。
- 尝试以符号链接、硬链接或共享 inode 证明快照不独立：`find` 与 `os.lstat()` 同时检查文件类型、链接计数和跨 change inode，全部 exit 0。
- 尝试以内容漂移证明文档治理误改产品需求：Change 0002/0003 的三个插件 PRD 3/3 byte-identical；`mvp-prd.md` 的 `diff -U0` 只显示第 10 行谱系说明差异，且第 12 行起产品需求正文的 `cmp -s` exit 0。
- 尝试以旧活动路径、断链或双事实源证明路由未收口：旧路径精确白名单、Markdown 链接扫描和旧目录不存在检查共同覆盖，全部 exit 0。
- 尝试以范围外 diff 证明迁移改变产品：相对实施基线 `060a70b` 的允许范围检查无范围外命中，产品代码与依赖专门检查无输出。
- 审查发现实施计划只要求更新 Change 0003 README，会使根 `docs/README.md` 继续显示“review 待 Task 5 生成”。控制器已授权 Task 5 对根索引做最小必要收口：只同步 Change 0003 的完成状态和真实 review 链接，不修改索引其他内容。

## 剩余风险

- 本验收的 Markdown 扫描只验证显式相对 `.md` 链接是否指向普通文件，不验证标题锚点、代码围栏中的非链接示例路径或外部 URL 可用性；旧文档路径另由精确白名单检查覆盖。
- 本次是 docs-only 迁移，未重新运行产品测试、构建或原生交互验收；范围门禁只能证明产品代码与依赖相对 `060a70b` 零变化，不能替代运行时健康声明。
- Task 5 未检查、启动、退出或重启 `/Applications/Personal Work Console.app`，因此不声明客户端运行状态。合并与发布前“客户端保持运行状态不变”必须由控制器最终复核。
