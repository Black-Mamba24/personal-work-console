# Change 0007：GitHub趋势插件

- Change ID：`0007-github-trending-plugin`
- 父迭代：[Change 0006：迭代收口自动化](../0006-iteration-closeout-automation/README.md)
- 状态：已实现并通过自动化、构建与真实 GitHub 页面抽样；待用户验收
- 类型：内置插件、远程公开榜单、DeepSeek 翻译、本地配置与缓存

## 目标

为花生桌面新增内置插件 `GitHub趋势`，在一个插件面板中查看 GitHub 周榜和月榜，并通过 DeepSeek 将仓库简介整理为 150 字以内的中文简介。插件在应用启动或重新聚焦时检查数据，以北京时间自然日为单位复用完整结果，避免重复请求和重复消耗模型 token。

## 当前范围

- 新增 `GitHub趋势` 内置插件。
- 使用一体式分段控件切换 `周榜` 与 `月榜`。
- 分别读取 GitHub Trending 的 weekly 与 monthly 页面，并按页面原有顺序展示全部条目，不分页。
- 每条展示仓库名称、当前周期新增 star 数、150 字以内简介；标题打开对应 GitHub 仓库。
- 中文简介优先使用 Trending 页面简介；页面简介为空时才读取仓库 README。
- README 摘要排除安装、使用命令、API 参数、配置、部署、Badge、目录、贡献、许可证、赞助和版本日志等内容。
- 第一版固定使用 `DeepSeek V4`，用户在插件内部设置 DeepSeek API Key。
- API Key 与当天完整缓存保存在插件实例的本地配置中；从工作台移除后重新添加仍保留。
- 应用启动或窗口重新聚焦时检查刷新；当天已有完整缓存时不发起 GitHub、README 或 DeepSeek 请求。
- 不提供手动刷新按钮，不提供语言筛选，不提供分页。

## 当前已确认决策

- 插件名称固定为 `GitHub趋势`，中间不加空格。
- 榜单数据来自 `https://github.com/trending?since=weekly` 与 `https://github.com/trending?since=monthly`。
- 周榜和月榜在一次刷新流程中一起获取和处理，并作为同一个北京时间日期的完整快照缓存。
- 只有 GitHub 榜单获取完整、需要的 README 兜底处理完成、DeepSeek 调用成功且所有待处理简介都有有效结果时，才写入当天缓存。
- 任一简介未成功生成时，其他条目仍正常展示；有榜单原始简介的条目回退到原文，没有榜单原始简介的条目展示 `暂无简介`；本次结果不写入缓存。
- 榜单页简介为空时才读取 README；不在中文互联网中搜索仓库介绍。
- 设置入口只在 `GitHub趋势` 卡片标题栏恢复省略号菜单。第一版菜单只有带齿轮图标的 `设置` 项；锁定与移除仍为直接图标，其他插件不新增菜单。
- 设置表单位于插件面板内部，不使用弹窗，也不混入全局通用设置表单。
- 模型显示名称固定为 `DeepSeek V4`；第一版不允许切换模型。
- API Key 输入框固定为密码模式，不提供明文显示开关。
- API Key 按用户确认以明文写入本机 `app-state.json`；不上传、不记录日志，但拥有本机数据文件读取权限的人可以看到该值。
- 当天完整缓存不依赖 API Key 是否仍存在；只有需要生成新一天的中文简介时才要求配置 API Key。

## 文档状态

本 change 只记录相对父迭代的增量产品需求，不复制历史全量 PRD：

- [Change 0007 增量产品需求](prd/iteration-prd.md)

当前 SDD 产物：

- [GitHub趋势插件技术规格](superpowers/specs/github-trending-plugin.md)
- [GitHub趋势插件实施计划](superpowers/plans/github-trending-plugin.md)
- [GitHub趋势插件实现验证记录](superpowers/reviews/github-trending-plugin-acceptance.md)

代码实现与实现验证已完成；真实 DeepSeek 翻译端到端因本次没有可用 API Key 而标记为未验证，当前待用户本地验收。
