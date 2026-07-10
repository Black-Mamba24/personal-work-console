# 文档迭代目录迁移实施计划

> **执行要求：** 使用 Subagent-Driven Development 逐任务实施；每个任务完成后由新的独立 reviewer 审查，Critical/Important 关闭后才能进入下一任务。

**目标：** 将现有按文档类型组织的 `docs/` 迁移为 `docs/changes/<change-id>/`，让每次迭代保存完整且不可变的 PRD 快照，并把该次 spec、plan、review 归档到同一 change。

**架构：** `docs/README.md` 只作为 change 索引和当前指针；`0001-mvp` 保存初始 MVP 生命周期，`0002-native-reliability-hardening` 保存可靠性加固生命周期，`0003-document-iteration-structure` 保存本次治理生命周期。PRD 快照跨 change 复制为独立普通文件，Superpowers 产物不跨 change 复制。

**技术栈：** Markdown、Git rename/copy、Shell/Node/Python 标准库只读验证；不新增依赖或生成器。

---

## 0. 绑定约束

- 关联 PRD：`docs/changes/0003-document-iteration-structure/prd/document-iteration-prd.md`
- 关联 spec：`docs/changes/0003-document-iteration-structure/superpowers/specs/document-iteration-structure.md`
- 实施基线：`060a70b`
- 允许修改：`docs/**`、根 `AGENTS.md`，仅在确有必要时修改根 `README.md`。
- 禁止修改：`apps/**`、`packages/**`、`prototypes/**`、依赖与构建配置、`.codegraph/**`。
- 历史 PRD 只做路径迁移和链接修正，不改写产品范围或行为。
- PRD 快照不得使用符号链接、硬链接或“见上一版本”占位。
- 所有文档默认使用中文。

## 1. 成功标准

1. `docs/` 只保留 `README.md` 和 `changes/`。
2. `0001`、`0002`、`0003` 都有 README、完整 `prd/` 快照和自己的 SDD 产物。
3. Change 0002/0003 的产品 PRD 和插件文档在本次未修改产品需求的前提下内容一致。
4. `AGENTS.md` 默认把新 spec 路由到 `docs/changes/<change-id>/superpowers/specs/`，并禁止回写历史 PRD。
5. 除本迁移 spec/plan/review 的来源映射外，不再出现旧活动路径 `docs/prd/`、`docs/plugins/`、`docs/superpowers/`。
6. Markdown 文件链接无断链，旧顶层分类目录不存在。
7. `git diff --name-only 060a70b..HEAD` 不命中产品源码或依赖文件。
8. `.codegraph/` 未被提交。

---

### Task 1: 归档 Change 0001 MVP 文档

**Files:**

- Create: `docs/changes/0001-mvp/README.md`
- Move: `docs/prd/mvp-prd.md` → `docs/changes/0001-mvp/prd/mvp-prd.md`
- Move: `docs/plugins/*.md` → `docs/changes/0001-mvp/prd/plugins/*.md`
- Move: `docs/superpowers/specs/2026-07-09-mvp-technical-design.md` → `docs/changes/0001-mvp/superpowers/specs/mvp-technical-design.md`
- Move: `docs/superpowers/specs/2026-07-09-mvp-ui-interaction-design.md` → `docs/changes/0001-mvp/superpowers/specs/mvp-ui-interaction-design.md`
- Move: `docs/superpowers/plans/2026-07-09-mvp-implementation.md` → `docs/changes/0001-mvp/superpowers/plans/mvp-implementation.md`
- Move: `docs/superpowers/reviews/2026-07-09-mvp-acceptance.md` → `docs/changes/0001-mvp/superpowers/reviews/mvp-acceptance.md`

**Step 1: 建立迁移前文件清单**

Run:

```bash
rg --files docs/prd docs/plugins docs/superpowers | sort
```

记录 Change 0001 的 8 个源文件，确认与 spec 映射一致。

**Step 2: 使用 Git rename 移动文件**

使用 `git mv` 完成上表映射，保留历史追踪。不要复制 Change 0002 文件，也不要改动正文。

**Step 3: 修正 Change 0001 内部路径**

- `mvp-prd.md` 的插件链接改为相对 `plugins/*.md`。
- `mvp-prd.md` 的当前技术 spec 指向同一 change 的 `../superpowers/specs/mvp-technical-design.md`。
- 技术 spec、UI spec 与 plan 的相互引用全部指向 `docs/changes/0001-mvp/...`。
- plan 中针对 PRD/spec/review 的示例命令同步使用新路径。
- 不改变行为、任务顺序或历史验收结论。

**Step 4: 创建 Change README**

必须包含：

```markdown
# Change 0001：MVP

- Change ID：`0001-mvp`
- 父迭代：无
- 状态：已实现；历史原生手动验收结果以 review 为准
- 类型：产品 MVP

## 目标
## 非目标
## 文档入口
## 实现与验收
## 剩余风险
```

文档入口使用 Markdown 链接指向本 change 的 PRD、三个插件文档、两个 spec、plan 和 review。

**Step 5: 验证 Change 0001**

Run:

```bash
rg --files docs/changes/0001-mvp | sort
rg -n "docs/(prd|plugins|superpowers)" docs/changes/0001-mvp || true
git diff --check
```

Expected:

- 文件集与目标结构一致。
- 不再命中旧文档路径。
- diff check 无输出。

**Step 6: 提交**

```bash
git add docs
git commit -m "docs: archive mvp iteration"
```

---

### Task 2: 建立 Change 0002 原生可靠性迭代

**Files:**

- Create: `docs/changes/0002-native-reliability-hardening/README.md`
- Create: `docs/changes/0002-native-reliability-hardening/prd/**`
- Move: `docs/superpowers/specs/2026-07-10-mvp-native-reliability-hardening-design.md` → `docs/changes/0002-native-reliability-hardening/superpowers/specs/mvp-native-reliability-hardening.md`
- Move: `docs/superpowers/plans/2026-07-10-mvp-native-reliability-hardening.md` → `docs/changes/0002-native-reliability-hardening/superpowers/plans/mvp-native-reliability-hardening.md`
- Move: `docs/superpowers/reviews/2026-07-10-mvp-hardening-acceptance.md` → `docs/changes/0002-native-reliability-hardening/superpowers/reviews/mvp-native-reliability-hardening-acceptance.md`

**Step 1: 复制独立 PRD 快照**

将 `docs/changes/0001-mvp/prd/` 的全部普通文件复制到 Change 0002 对应路径。

禁止使用符号链接或硬链接。复制后运行：

```bash
find docs/changes/0002-native-reliability-hardening/prd -type l -print
```

Expected: 无输出。

**Step 2: 迁移本次 SDD 产物**

使用 `git mv` 完成上表三个文件映射。

**Step 3: 修正 Change 0002 路径**

- PRD 中的插件链接使用本 change 的相对 `plugins/*.md`。
- PRD 的基础技术设计链接指向父迭代 Change 0001。
- hardening spec 的 PRD 链接指向 Change 0002 快照。
- hardening spec 的基础技术/UI 设计链接指向 Change 0001。
- hardening plan 和 review 只引用 Change 0002 的 spec/plan/review 与 PRD 快照。
- 计划中的 `git add`、创建 review 和验证命令全部使用新路径。

**Step 4: 创建 Change README**

状态必须写为：自动化、Rust、Tauri `.app` 构建和启动已通过；剪贴板、通知与睡眠/退出等真实交互仍受辅助访问限制，详见 review。

README 链接到完整 PRD 快照、本次 spec、plan 和 review，并声明父迭代 `0001-mvp`。

**Step 5: 验证快照与路径**

Run:

```bash
diff -qr docs/changes/0001-mvp/prd/plugins docs/changes/0002-native-reliability-hardening/prd/plugins
rg -n "docs/(prd|plugins|superpowers)" docs/changes/0002-native-reliability-hardening || true
git diff --check
```

Expected:

- 三个插件 PRD 内容一致。
- 不再命中旧活动路径。
- diff check 无输出。

**Step 6: 提交**

```bash
git add docs
git commit -m "docs: archive native reliability iteration"
```

---

### Task 3: 完成 Change 0003 与根文档索引

**Files:**

- Modify: `docs/README.md`
- Create: `docs/changes/0003-document-iteration-structure/README.md`
- Create: `docs/changes/0003-document-iteration-structure/prd/mvp-prd.md`
- Create: `docs/changes/0003-document-iteration-structure/prd/plugins/*.md`
- Existing: `docs/changes/0003-document-iteration-structure/prd/document-iteration-prd.md`
- Existing: `docs/changes/0003-document-iteration-structure/superpowers/specs/document-iteration-structure.md`
- Existing: `docs/changes/0003-document-iteration-structure/superpowers/plans/document-iteration-migration.md`

**Step 1: 复制 Change 0003 的完整产品 PRD 快照**

从 Change 0002 复制 `mvp-prd.md` 与 `plugins/`，保留 `document-iteration-prd.md`。

验证无符号链接：

```bash
find docs/changes/0003-document-iteration-structure/prd -type l -print
```

Expected: 无输出。

**Step 2: 修正本 change 的 PRD 路径**

- 插件链接使用相对 `plugins/*.md`。
- 基础产品技术设计指向父链 Change 0001。
- 产品需求正文不得因文档治理发生变化。

Change 0002 与 0003 的产品 PRD 快照内容应保持一致。

**Step 3: 创建 Change 0003 README**

README 必须说明：

- 父迭代是 Change 0002。
- 本次只改变文档治理，不改变产品。
- PRD 入口同时包含完整产品快照与文档治理 PRD。
- spec、plan、review 均位于本 change。
- review 在 Task 5 完成前标记为“待生成”。

**Step 4: 重写根 `docs/README.md`**

包含：

1. change-first 原则。
2. `0001`、`0002`、`0003` 的有序索引、父迭代和真实状态。
3. 当前有效 PRD 指向 Change 0003。
4. 创建下一 change 的七步 SDD 流程。
5. 历史 PRD 不得回写；必须复制上一快照后再修改。
6. 根目录不保存第二份 PRD/spec 的规则。

**Step 5: 验证结构**

```bash
rg --files docs/changes/0003-document-iteration-structure | sort
diff -q docs/changes/0002-native-reliability-hardening/prd/mvp-prd.md docs/changes/0003-document-iteration-structure/prd/mvp-prd.md
diff -qr docs/changes/0002-native-reliability-hardening/prd/plugins docs/changes/0003-document-iteration-structure/prd/plugins
git diff --check
```

Expected: 产品 PRD 快照一致；本 change 另有治理 PRD/spec/plan；diff check 无输出。

**Step 6: 提交**

```bash
git add docs
git commit -m "docs: establish iteration documentation index"
```

---

### Task 4: 更新仓库路由与清除旧活动引用

**Files:**

- Modify: `AGENTS.md`
- Modify: `README.md`（仅当现有描述需要明确 change-first 路由）
- Modify: `docs/**/*.md`（只处理遗漏的活动路径）

**Step 1: 更新 `AGENTS.md` SDD 默认路径**

将固定的 `docs/superpowers/specs/` 改为：

```text
docs/changes/<change-id>/superpowers/specs/
```

增加：

- 开始新迭代前必须创建下一编号 change。
- 从上一 change 复制完整 `prd/`，只在新 change 修改。
- 历史 change 的 PRD 不得回写。
- spec、plan、review 必须放入当前 change 的对应目录。

**Step 2: 更新文件路由**

- 当前产品 PRD和插件需求指向 Change 0003。
- MVP 技术/UI spec 与实现计划指向 Change 0001。
- 原生可靠性 spec、plan、review 指向 Change 0002。
- 文档治理 PRD/spec/plan 指向 Change 0003。

**Step 3: 清除旧活动路径**

Run:

```bash
rg -n "docs/(prd|plugins|superpowers)" AGENTS.md README.md docs --glob '*.md'
```

只允许以下文件保留旧路径作为迁移来源说明：

- Change 0003 的 `document-iteration-prd.md`
- Change 0003 的 `document-iteration-structure.md`
- Change 0003 的 `document-iteration-migration.md`
- 后续生成的 migration acceptance review

其他命中必须更新或删除。

**Step 4: 验证旧目录消失**

```bash
test ! -d docs/prd
test ! -d docs/plugins
test ! -d docs/superpowers
```

Expected: 三条命令 exit 0。

**Step 5: 验证修改范围**

```bash
git diff --name-only 060a70b..HEAD
git diff --check
git ls-files | rg '^\.codegraph/' || true
```

Expected:

- 只命中 `docs/**` 与 `AGENTS.md`，如修改根 README 则额外命中 `README.md`。
- diff check 无输出。
- `.codegraph/` 无输出。

**Step 6: 提交**

```bash
git add AGENTS.md README.md docs
git commit -m "docs: route development through iteration changes"
```

若根 README 没有修改，不要为了匹配命令而触碰它。

---

### Task 5: 记录迁移验收并完成对抗性审查

**Files:**

- Create: `docs/changes/0003-document-iteration-structure/superpowers/reviews/document-iteration-acceptance.md`
- Modify: `docs/changes/0003-document-iteration-structure/README.md`

**Step 1: 验证最终结构**

Run:

```bash
find docs -maxdepth 2 -mindepth 1 -print | sort
rg --files docs/changes | sort
```

Expected:

- `docs/` 顶层只有 `README.md` 和 `changes/`。
- 三个 change 均有 README、完整 PRD 快照和本次 SDD 产物。

**Step 2: 验证 PRD 独立性与一致性**

Run:

```bash
find docs/changes -path '*/prd/*' -type l -print
diff -qr docs/changes/0001-mvp/prd/plugins docs/changes/0002-native-reliability-hardening/prd/plugins
diff -q docs/changes/0002-native-reliability-hardening/prd/mvp-prd.md docs/changes/0003-document-iteration-structure/prd/mvp-prd.md
diff -qr docs/changes/0002-native-reliability-hardening/prd/plugins docs/changes/0003-document-iteration-structure/prd/plugins
```

Expected: 无符号链接；比较命令均 exit 0。

**Step 3: 验证 Markdown 链接**

使用 Python 标准库只读检查相对 `.md` 链接：

```bash
python3 - <<'PY'
import pathlib
import re
import sys

root = pathlib.Path('.').resolve()
broken = []
pattern = re.compile(r'\[[^\]]+\]\(([^)]+\.md)(?:#[^)]+)?\)')

for source in pathlib.Path('docs').rglob('*.md'):
    text = source.read_text(encoding='utf-8')
    for target in pattern.findall(text):
        if '://' in target:
            continue
        path = (root / target.lstrip('/')) if target.startswith('docs/') else (source.parent / target)
        if not path.resolve().is_file():
            broken.append(f'{source}: {target}')

if broken:
    print('\n'.join(broken))
    sys.exit(1)
PY
```

Expected: exit 0，无输出。

**Step 4: 验证范围与 Git 状态**

```bash
git diff --name-only 060a70b..HEAD | rg -v '^(docs/|AGENTS\.md$|README\.md$)' || true
git diff --check
git ls-files | rg '^\.codegraph/' || true
git status --short
```

Expected:

- 第一条、第二条、第三条无输出。
- status 只包含待提交的 acceptance 与 Change 0003 README。

**Step 5: 创建验收记录**

验收文档必须包含：

```markdown
# Change 0003 文档迭代目录验收记录

## 结构验证
## PRD 快照验证
## 路径与链接验证
## 范围验证
## 对抗性审查
## 剩余风险
```

逐项填写真实命令、结果和未验证项。禁止把扫描未覆盖的内容写成通过。

**Step 6: 更新 Change 0003 README**

- review 入口改为真实链接。
- 状态改为“迁移完成，验收结果见 review”。
- 保留实际剩余风险；没有则写“无已知剩余风险”。

**Step 7: 提交**

```bash
git add docs/changes/0003-document-iteration-structure
git commit -m "docs: record iteration migration acceptance"
```

---

## 最终独立审查

所有任务完成后，使用独立 reviewer 审查 `060a70b..HEAD`：

- PRD 快照是否完整且独立。
- change 归属是否准确。
- 是否存在断链、旧活动路径或双事实源。
- `AGENTS.md` 是否真正约束未来迭代。
- 是否误改产品需求或运行代码。
- acceptance 是否如实记录结果。

Critical 和 Important 必须修复并复审关闭；Minor 记录到最终交付。

## 合并与发布

最终审查和 fresh verification 通过后：

1. 将 `codex/document-iteration-structure` fast-forward 合并到 `main`。
2. 在 main 上重复结构、链接、范围和 `git diff --check` 验证。
3. 推送 `origin/main`。
4. 保持 `/Applications/Personal Work Console.app` 运行状态不变。
