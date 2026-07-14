# Task 4 报告：README 和 AGENTS Rules

## 状态

已完成。按任务 brief 更新了 README、AGENTS、docs 索引及 Change 0006 当前状态/spec 状态；未修改 shell 脚本或测试。

## 变更

- `README.md`：增加手动运行 `scripts/close-iteration.sh` 的迭代收口说明、执行范围和失败边界。
- `AGENTS.md`：增加 Change 0006 文件路由和整体验收语义触发规则。
- `docs/README.md`：补充 Change 0006 实施计划链接，并同步索引和当前参考段落状态。
- `docs/changes/0006-iteration-closeout-automation/README.md`：标记为“技术规格已批准，实施进行中”。
- `docs/changes/0006-iteration-closeout-automation/superpowers/specs/iteration-closeout-automation.md`：标记为“已批准”。

## 验证

执行 brief 指定命令：

```bash
rg -n "scripts/close-iteration.sh|迭代收口自动化|0006-iteration-closeout-automation/superpowers/plans/iteration-closeout-automation.md" README.md AGENTS.md docs/README.md
```

命令退出码为 0，三个文件均出现预期匹配。另已执行 `git diff --check`，无空白错误；提交范围仅包含五个指定文档，工作树干净。

## 提交

- `cb0f270 docs: document iteration closeout automation`
- `7e79de4 docs: mark change 0006 spec approved`

## 自审与关注事项

自审时发现 docs 索引中的 Change 0006 状态原先仍为“需求与技术方案待用户审阅”，与已批准 spec 不一致，已在第二个提交中同步为“技术规格已批准，实施进行中”。未发现其他超出任务范围的变更或阻塞事项。
