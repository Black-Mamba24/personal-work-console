# Change 0004：工作台体验与品牌更新

- Change ID：`0004-workbench-experience-and-brand-refresh`
- 父迭代：[Change 0003：文档迭代结构](../0003-document-iteration-structure/README.md)
- 状态：实现中；第五轮验收修复已构建并安装，待用户重新授权后目视确认后台通知图标和剩余真实 UI 人工验收
- 类型：产品行为、插件交互、桌面品牌与可靠性修复

## 目标

根据三个内置插件的真实使用反馈，简化工作台布局交互，提高插件内信息密度，修复健康提醒与二维码图片选择问题，并将产品品牌从 Personal Work Console 更新为“花生桌面”。

## 当前范围

- 用卡片级锁定替代全局布局编辑模式，并为锁定状态下的移动尝试提供明确反馈。
- 将卡片移除操作改为直接可见的垃圾桶按钮。
- 移除没有剩余有效操作的卡片省略号菜单。
- 移除全局布局编辑模式、相关快捷键和整个右下角快速入口。
- 调整默认窗口尺寸并暂时隐藏设置入口。
- 诊断并修复健康提醒未触发问题，压缩提醒列表布局。
- 保障所有输入与输出文本选择不会触发卡片移动。
- 统一编辑、删除、锁定等紧凑操作的图标语义与无障碍说明。
- 简化 JSON 工具的复制流程并提供插件内 Toast。
- 修复二维码图片选择展示，支持剪贴板图片输入，简化解码结果复制。
- 将应用名称更新为“花生桌面”，并形成适合 macOS App 图标的花生 Logo。

## 当前已确认决策

- 锁定卡片时禁止移动和调整尺寸；解锁卡片时允许两者。
- 新添加插件默认解锁；从历史状态迁移的现有插件默认锁定。
- 插件位置、宽高和锁定状态都进行本地持久化；重启和移除后恢复均保留原状态。
- 只有卡片标题栏的非按钮区域可以拖动；标题栏按钮和插件内容区不能拖动。
- 解锁卡片标题栏使用 `grab/grabbing` 光标表达可拖动状态，其他区域保持常规或原生光标。
- 用户尝试拖动锁定卡片时不抖动卡片，只让锁图标高亮并闪烁两次。
- Logo 保留可爱花生、简洁表情和小皇冠，收敛为主体突出、少量扁平色、强轮廓的专业标志，且不包含 AI 水印。
- 默认桌面窗口尺寸为 `1500×1000`。

## 文档状态

从本 change 起，PRD 改为只记录相对父迭代的产品增量，不再复制完整快照：

- [Change 0004 增量产品需求](prd/iteration-prd.md)

PRD 只承担产品参考作用。脑暴完成并经用户确认后，在 `superpowers/specs/` 写入可独立指导实现的本次 spec；spec、plan 和 review 不从历史 change 复制。

当前实施文档与品牌参考：

- [花生桌面工作台体验与品牌更新技术规格](superpowers/specs/workbench-experience-and-brand-refresh.md)
- [皇冠花生 Logo 概念稿](assets/peanut-logo-concept.png)

spec 已获得用户书面批准，实施计划见：

- [花生桌面工作台体验与品牌更新实施计划](superpowers/plans/workbench-experience-and-brand-refresh.md)
- [Change 0004 部分验收与阻塞记录](superpowers/reviews/workbench-experience-and-brand-refresh-acceptance.md)

当前已完成卡片级锁定、插件交互修复、原生提醒调度、通知运行时快照同步，以及“花生桌面”品牌更新。真实打包应用已通过前台、最小化、隐藏、完全退出和重启不补发验收。第五轮验收修复已将 bundle identifier 切换为 `com.peanutdesktop.desktop`，把旧 `com.personalworkconsole.desktop` 数据迁移到新数据目录，并验证当前安装包 `CFBundleIconFile=peanut-desktop-v2.icns`、图标哈希和 LaunchServices 新注册链路。

本 change 仍保持“实现中”：新 identifier 的 macOS 通知授权和后台通知图标最终外观、Mac 睡眠、系统设置中关闭/恢复通知、真实 UI 临界编辑/删除、文件选择和布局重启恢复尚未完整人工验收，不得标记为完成。
