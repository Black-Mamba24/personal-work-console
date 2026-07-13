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

## 数据与边界

- 工作台布局、插件添加状态和插件配置保存在本地。
- AI资讯只读取 AIHot 公开 API，不持久化资讯数据。
- 除 AI资讯读取公开资讯外，当前产品不引入账号、云同步、AI API Key 或大模型调用。
