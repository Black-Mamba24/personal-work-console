# 文档迭代治理 PRD

## 1. 文档信息

- Change ID：`0003-document-iteration-structure`
- 父迭代：`0002-native-reliability-hardening`
- 状态：已确认，等待实施
- 日期：2026-07-10
- 类型：工程流程与文档治理，不改变产品行为

## 2. 用户问题

当前 PRD、插件需求、Superpowers spec、计划和验收记录按文档类型集中存放。随着迭代增加，同一目录会同时出现不同日期、不同范围和不同完成状态的文件，阅读者必须依靠文件名和链接自行还原一次迭代的完整上下文。

这会产生三个直接问题：

1. 无法从一个目录完整看到某次迭代采用的 PRD、spec、计划和验收证据。
2. 当前事实源与历史事实源混在一起，后续修改可能意外改变历史上下文。
3. Agent 或开发者需要跨目录追踪路径，增加遗漏 PRD、误用旧 spec 和跳过验收记录的风险。

## 3. 产品目标

将 `docs/` 调整为以 change 为基本单元的迭代文档库，使每次迭代都具备完整、可追溯、不可被未来迭代改写的 PRD 快照，以及本次迭代自己的 SDD 产物。

成功后，阅读者进入一个 change 目录即可回答：

- 这次迭代基于什么完整 PRD？
- 本次新增或修改了什么？
- 使用了哪些 spec 和实施计划？
- 验收结果与剩余风险是什么？
- 它的父迭代和当前状态是什么？

## 4. 核心原则

### 4.1 完整 PRD 快照

每个 change 的 `prd/` 必须保存该迭代采用的完整 PRD 快照，包括产品 PRD 和插件专项需求。

创建新 change 时，从上一 change 复制完整 `prd/`，只在新目录内修改。历史 change 的 PRD 不再被后续迭代编辑。

### 4.2 SDD 产物归属于迭代

每个 change 的 `superpowers/` 只保存该次迭代产生的：

- `specs/`
- `plans/`
- `reviews/`

历史 spec 不复制到新 change；新 spec 通过父迭代链接声明继承关系。

### 4.3 根目录只做索引

`docs/README.md` 只负责：

- 列出 change 顺序、主题和状态。
- 指向当前有效 PRD 快照。
- 说明创建下一 change 的 SDD 流程。
- 在 change 收口时同步该 change 的状态和当前有效 PRD 指针。

根目录不保留第二份产品 PRD 或 spec，避免双事实源。

### 4.4 可排序命名

change 使用四位递增编号和语义化 slug：

```text
0001-mvp
0002-native-reliability-hardening
0003-document-iteration-structure
```

不得使用只有 `change1`、日期或模糊标题的目录名。

## 5. 目标目录结构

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
    │       ├── plans/
    │       └── reviews/
    ├── 0002-native-reliability-hardening/
    │   └── ...
    └── 0003-document-iteration-structure/
        └── ...
```

每个 change 的 `README.md` 至少记录：

- Change ID
- 父迭代
- 状态
- 目标与非目标
- PRD、spec、plan、review 入口
- 实现提交或分支
- 已知剩余风险

## 6. 首次迁移范围

### 6.1 `0001-mvp`

包含 2026-07-09 的完整 MVP PRD、三个插件需求、技术设计、UI/交互设计、实施计划和验收记录。

### 6.2 `0002-native-reliability-hardening`

复制 `0001-mvp/prd/` 作为完整 PRD 快照；包含 2026-07-10 的原生可靠性 spec、计划和验收记录。

### 6.3 `0003-document-iteration-structure`

复制 `0002-native-reliability-hardening/prd/` 作为完整产品 PRD快照，并增加本文档作为本次工程治理 PRD；包含本次目录迁移的 spec、计划和验收记录。

## 7. SDD 工作流

每个新 change 必须按以下顺序推进：

1. 分配下一个 change ID，并复制上一 change 的完整 `prd/`。
2. 在新 change 中更新 PRD，明确用户问题、范围、非目标和验收标准。
3. 在同一 change 的 `superpowers/specs/` 创建或更新 spec，完成歧义、矛盾和范围蔓延审查。
4. 使用 `writing-plans` 在 `superpowers/plans/` 生成实施计划。
5. 使用 Superpowers 执行工作流实施；多任务工作优先使用 Subagent-Driven Development。
6. 在 `superpowers/reviews/` 记录 fresh verification、人工验收和剩余风险。
7. 收口时同步当前 change `README.md` 状态、根索引中的迭代状态与当前 PRD 指针，以及 `AGENTS.md` 的当前产品 PRD 和插件文件路由；任一项未同步，不得将 change 标记为完成或声称交付完成。未来迭代不得回写该 change 的 PRD。

## 8. 范围

- 迁移现有 `docs/prd/`、`docs/plugins/` 和 `docs/superpowers/`。
- 创建三个 change 目录和根索引。
- 更新 Markdown 内部路径、根 `AGENTS.md` 和必要的 README 路由。
- 为本次文档治理创建 PRD、spec、plan 和 review。

## 9. 非目标

- 不改变应用代码、产品行为、持久化结构或依赖。
- 不重写 Git 历史。
- 不新增文档生成器、脚手架、CI 检查或第三方依赖。
- 不把 `prototypes/`、应用源码或 `.superpowers/sdd/` 运行记录迁入 `docs/changes/`。
- 不补写过去不存在的产品功能或扩大历史 PRD。

## 10. 验收标准

- `docs/` 下只保留根索引和 `changes/`。
- `0001`、`0002`、`0003` 均有完整 PRD 快照。
- 每个 change 均有 README，且 SDD 产物归属正确。
- 当前有效文档路由明确指向 `0003`。
- 所有活动 Markdown 链接与 `AGENTS.md` 路由均使用新路径。
- 创建下一 change 的流程强制在收口时同步当前 change README、根迭代索引与当前 PRD 指针、`AGENTS.md` 当前 PRD 和插件文件路由；未全部同步不得完成。
- 历史 PRD 不通过链接复用或符号链接共享文件。
- 旧的 `docs/prd/`、`docs/plugins/`、`docs/superpowers/` 目录不再存在。
- `apps/`、`packages/` 和产品运行行为零改动。
- `.codegraph/` 未被提交。

## 11. 风险与取舍

- 完整 PRD 快照会增加少量重复文件，这是换取历史自包含和不可变性的明确成本。
- 历史 plan 中包含旧路径时必须机械更新，否则示例命令和事实路由会失效。
- 本次迁移必须在单一变更内完成，避免仓库长期处于新旧路径混用状态。
