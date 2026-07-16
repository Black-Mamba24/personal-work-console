# 花生桌面

花生桌面是一个本地优先的插件化个人工作台。仓库名沿用 Personal Work Console，但当前产品入口以桌面客户端为主。

## 本地启动

```bash
npm install
npm run dev
```

`npm run dev` 会启动 `apps/desktop` 的 Vite 开发服务。需要运行 Tauri 桌面壳时使用：

```bash
npm run tauri -- dev
```

## 常用命令

```bash
npm run test
npm run build
npm run tauri -- build
```

- `npm run test`：运行所有 workspace 测试。
- `npm run build`：构建桌面前端。
- `npm run tauri -- build`：构建 Tauri 桌面应用。

## 迭代收口

当前迭代完成并通过验收后，在对应 `codex/<四位 Change ID>-<slug>` worktree 中运行：

```bash
scripts/close-iteration.sh
```

脚本会检查当前迭代文档、验证 feature 分支、提交并推送 feature、以 `--no-ff` 合并到 `main`、在 `main` 上重新验证，并将已验证的 merge SHA 推送到 `origin/main`，最后删除本地 feature worktree 和本地 feature 分支。远端 feature 分支会保留用于追溯。

脚本不会自动 pull/rebase `main`，不会删除远端 feature 分支，也不会安装或发布 App。若验证后本地 `main` 被并发推进，本地 `main` 可以领先于 `origin/main`，需要人工处理；脚本不会推送该无关提交。任一门禁失败时，脚本会停在可恢复状态并打印失败阶段。

## 目录结构

- `apps/desktop`：Tauri 桌面客户端和 React 工作台。
- `packages`：插件协议、存储、工作台核心等共享包。
- `docs/changes`：按 Change ID 管理的 PRD、spec、plan 和 review。
- `prototypes`：历史原型，正式代码不得从这里导入。

## 支持的内置插件

| 插件 | 功能 |
| --- | --- |
| 健康提醒 | 配置间隔或固定时间提醒，并通过 macOS 桌面通知提示用户。 |
| JSON 工具 | 格式化、压缩 JSON，并把结果写入剪贴板。 |
| 二维码生成器 | 根据文本生成二维码，支持复制二维码内容和从本地图片解码。 |
| AI资讯 | 读取 AIHot 公开 API，展示今天/昨天精选资讯与近 7 天 `score` Top10，支持手动刷新、打开时刷新和 5 分钟自动刷新。 |
| GitHub趋势 | 展示 GitHub 周榜与月榜，通过 DeepSeek 生成中文简介，并按北京时间缓存当天完整结果。 |

## 数据与边界

- 工作台布局、插件添加状态和插件配置保存在本地。
- AI资讯只读取 AIHot 公开 API，不持久化资讯数据。
- GitHub趋势联网读取 GitHub，并把用户配置的 DeepSeek API Key 与完整天级结果保存在本机插件配置中。
- 当前产品仍不引入账号或云同步。
