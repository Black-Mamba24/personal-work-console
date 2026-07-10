# 文档迭代目录技术规格

## 1. 文档信息

- Change ID：`0003-document-iteration-structure`
- 关联 PRD：`docs/changes/0003-document-iteration-structure/prd/document-iteration-prd.md`
- 父迭代：`0002-native-reliability-hardening`
- 状态：已确认，可进入规划
- 日期：2026-07-10
- 变更类型：docs-only

## 2. 问题定义

现有目录按文档类型组织：

```text
docs/prd/
docs/plugins/
docs/superpowers/specs/
docs/superpowers/plans/
docs/superpowers/reviews/
```

这种结构不能表达一次迭代的完整生命周期，也无法保证历史 PRD 在未来修改时保持原样。本次变更把 change 提升为文档的一等边界，同时保持产品代码和 Git 历史不变。

## 3. 事实、假设与约束

### 3.1 已确认事实

- 用户要求每个 change 保存完整、不可变的 PRD 快照。
- 当前存在两个产品实现迭代：2026-07-09 MVP 与 2026-07-10 原生可靠性加固。
- 当前文档共包含一个 MVP PRD、三个插件专项文档、三个 spec、两个 plan 和两个 review。
- 根 `AGENTS.md` 和多份 Markdown 使用现有绝对仓库路径。

### 3.2 设计假设

- 保留仓库既有的 `docs/` 复数命名，不改为 `doc/`。
- 使用 `docs/changes/<四位编号>-<slug>/`，保证字典序等于迭代顺序。
- 完整快照只强制用于 `prd/`；Superpowers 产物按产生它们的 change 归档，不跨 change 复制。
- 本次文档治理是第三个 change，并从第二个 change 继承完整产品 PRD 快照。

### 3.3 约束

- 文档默认使用中文。
- 不新增依赖、脚本、配置格式或生成器。
- 不改变应用源码和产品数据。
- 不提交 `.codegraph/`、构建产物或临时运行记录。

## 4. 目标结构

```text
docs/
├── README.md
└── changes/
    ├── 0001-mvp/
    │   ├── README.md
    │   ├── prd/
    │   │   ├── mvp-prd.md
    │   │   └── plugins/
    │   │       ├── health-reminder.md
    │   │       ├── json-tools.md
    │   │       └── qr-code-generator.md
    │   └── superpowers/
    │       ├── specs/
    │       │   ├── mvp-technical-design.md
    │       │   └── mvp-ui-interaction-design.md
    │       ├── plans/
    │       │   └── mvp-implementation.md
    │       └── reviews/
    │           └── mvp-acceptance.md
    ├── 0002-native-reliability-hardening/
    │   ├── README.md
    │   ├── prd/
    │   │   ├── mvp-prd.md
    │   │   └── plugins/
    │   │       ├── health-reminder.md
    │   │       ├── json-tools.md
    │   │       └── qr-code-generator.md
    │   └── superpowers/
    │       ├── specs/
    │       │   └── mvp-native-reliability-hardening.md
    │       ├── plans/
    │       │   └── mvp-native-reliability-hardening.md
    │       └── reviews/
    │           └── mvp-native-reliability-hardening-acceptance.md
    └── 0003-document-iteration-structure/
        ├── README.md
        ├── prd/
        │   ├── mvp-prd.md
        │   ├── document-iteration-prd.md
        │   └── plugins/
        │       ├── health-reminder.md
        │       ├── json-tools.md
        │       └── qr-code-generator.md
        └── superpowers/
            ├── specs/
            │   └── document-iteration-structure.md
            ├── plans/
            │   └── document-iteration-migration.md
            └── reviews/
                └── document-iteration-acceptance.md
```

空目录不依赖占位文件。每个已存在迭代都必须有实际 spec、plan 和 review，因此目标结构不会产生空的 Superpowers 子目录。

## 5. 迁移映射

### 5.1 Change 0001

| 当前文件 | 目标文件 |
| --- | --- |
| `docs/prd/mvp-prd.md` | `docs/changes/0001-mvp/prd/mvp-prd.md` |
| `docs/plugins/*.md` | `docs/changes/0001-mvp/prd/plugins/*.md` |
| `docs/superpowers/specs/2026-07-09-mvp-technical-design.md` | `docs/changes/0001-mvp/superpowers/specs/mvp-technical-design.md` |
| `docs/superpowers/specs/2026-07-09-mvp-ui-interaction-design.md` | `docs/changes/0001-mvp/superpowers/specs/mvp-ui-interaction-design.md` |
| `docs/superpowers/plans/2026-07-09-mvp-implementation.md` | `docs/changes/0001-mvp/superpowers/plans/mvp-implementation.md` |
| `docs/superpowers/reviews/2026-07-09-mvp-acceptance.md` | `docs/changes/0001-mvp/superpowers/reviews/mvp-acceptance.md` |

优先使用 Git rename 保留历史追踪；移动后统一更新内部链接。

### 5.2 Change 0002

将 Change 0001 的完整 `prd/` 内容复制为独立文件，再迁移：

| 当前文件 | 目标文件 |
| --- | --- |
| `docs/superpowers/specs/2026-07-10-mvp-native-reliability-hardening-design.md` | `docs/changes/0002-native-reliability-hardening/superpowers/specs/mvp-native-reliability-hardening.md` |
| `docs/superpowers/plans/2026-07-10-mvp-native-reliability-hardening.md` | `docs/changes/0002-native-reliability-hardening/superpowers/plans/mvp-native-reliability-hardening.md` |
| `docs/superpowers/reviews/2026-07-10-mvp-hardening-acceptance.md` | `docs/changes/0002-native-reliability-hardening/superpowers/reviews/mvp-native-reliability-hardening-acceptance.md` |

### 5.3 Change 0003

将 Change 0002 的完整 `prd/` 内容复制为独立文件，并保留：

- `prd/document-iteration-prd.md`
- `superpowers/specs/document-iteration-structure.md`
- 本次 `writing-plans` 生成的 plan
- 迁移完成后的 acceptance review

## 6. Change README 契约

三个 README 使用相同最小结构：

```markdown
# <Change 标题>

- Change ID：...
- 父迭代：...
- 状态：...
- 类型：...

## 目标
## 非目标
## 文档入口
## 实现与验收
## 剩余风险
```

状态必须反映历史事实，不因为目录迁移而把未完成的人工验收写成已通过。

## 7. 根索引契约

`docs/README.md` 必须包含：

- 目录原则与不可变 PRD 规则。
- 三个 change 的顺序、父子关系和状态。
- 当前有效 PRD 入口，指向 Change 0003 的快照。
- 新 change 的七步 SDD 流程。
- change 收口时同步当前 change README、根索引中的迭代状态与当前 PRD 指针；任一项未同步时，根索引不得把该 change 标记为完成。
- 禁止直接在历史 change 修改 PRD 的说明。

根索引不得复制 PRD 正文。

## 8. 路由更新

### 8.1 `AGENTS.md`

- spec 默认路径改为 `docs/changes/<change-id>/superpowers/specs/`。
- 文件路由指向 Change 0003 的当前完整 PRD 快照。
- 历史技术设计与实施计划指向 Change 0001。
- 原生可靠性 spec、plan 和 review 指向 Change 0002。
- 增加规则：开始新工作前先创建 change；不得回写历史 change 的 PRD。
- 增加收口硬约束：必须同步当前 change README、根迭代索引与当前 PRD 指针，以及 `AGENTS.md` 的当前产品 PRD 和插件文件路由；未全部同步不得完成。

### 8.2 Markdown 内部链接

- Change 0001 内部链接只指向 Change 0001 或仓库源码。
- Change 0002 的 PRD 链接指向 Change 0002 快照；继承的技术/UI 设计可以明确链接父迭代 Change 0001。
- Change 0003 的当前 PRD 链接指向 Change 0003 快照；迁移 spec 可引用 Change 0001/0002 的历史产物。
- 所有示例命令中的文档目标路径同步更新。

## 9. 不可变规则

- 新 change 建立后，上一 change 的 `prd/` 进入只读历史状态。
- 产品需求变化只能通过复制上一快照到新 change 后修改。
- 不使用符号链接、引用占位文件或“见上一版本”代替完整 PRD 快照。
- 历史 spec、plan、review 不复制到新 change，也不因新迭代重写结论。
- 如发现历史文档事实错误，通过新 change 记录勘误，不静默修改历史 PRD。

## 10. 数据与持久化影响

无产品数据、应用持久化或 schema 影响。Git 只记录 Markdown 移动、复制、内容路径更新和 `AGENTS.md` 路由变化。

## 11. 范围控制

允许修改：

- `docs/**`
- 根 `AGENTS.md`
- 根 `README.md` 中确有需要的文档入口文字

禁止修改：

- `apps/**`
- `packages/**`
- `prototypes/**`
- `package.json`、lockfile 和构建配置
- `.codegraph/**`

## 12. 验证计划

### 12.1 结构验证

- `docs/` 只包含 `README.md` 和 `changes/`。
- 三个 change 的必需 README、PRD、spec、plan、review 均存在。
- 三份 PRD 快照是独立普通文件，不是符号链接。
- 旧顶层分类目录不存在。

### 12.2 路径验证

- 扫描 `AGENTS.md`、根 README 和全部 Markdown 的活动链接与代码路径。
- 除本迁移 spec/plan 的来源映射外，不再引用旧的 `docs/prd/`、`docs/plugins/`、`docs/superpowers/`。
- 使用仓库内相对或绝对 Markdown 路径逐个确认目标存在。

### 12.3 范围验证

- `git diff --name-only` 只命中 `docs/**`、`AGENTS.md`，以及必要时的根 `README.md`。
- `git diff --check` 无输出。
- `git ls-files` 不包含 `.codegraph/`。
- 应用源码和依赖文件与迁移前 SHA 完全一致。

### 12.4 内容验证

- Change 0001、0002、0003 的 PRD 快照文件集一致。
- Change 0002 与 0003 的产品 PRD 快照在本次未修改产品需求的前提下内容一致。
- 每个 change README 的状态与对应 review 一致。
- 根索引当前指针指向 Change 0003。

## 13. 验收标准

- 用户可以从任一 change 目录找到完整 PRD 快照和该迭代 SDD 产物。
- 未来 change 有单一、明确、可重复的创建流程。
- 未来 change 未同步当前 README、根迭代索引与当前 PRD 指针、`AGENTS.md` 当前 PRD 和插件文件路由时不能完成收口。
- 迁移后不存在双事实源或断链。
- 历史 PRD 不再需要也不允许被未来迭代读取后回写。
- 产品运行行为和代码零变化。

## 14. 歧义、矛盾与范围蔓延审查

- “完整快照”仅指 PRD 与插件需求，不要求复制历史 spec/plan/review，避免伪造本次产物。
- `0003` 是文档治理 change，但仍携带当前完整产品 PRD 快照，以保持所有 change 结构一致。
- 保留 `docs/` 而不是改为 `doc/`，避免无收益的仓库级命名变化。
- 不引入模板生成器或 CI；流程先通过目录契约与 `AGENTS.md` 执行。
- 不借迁移机会改写产品需求、技术结论或代码。

审查结论：无未解决歧义、无与现有 PRD 冲突、无范围外产品变更，可进入 `writing-plans`。
