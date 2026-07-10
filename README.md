# Personal Work Console

Personal Work Console 是一个本地优先、插件化的个人工作台。

## 项目结构

- `prototypes/`：探索性 Demo 和视觉原型。这里的代码可以快速变化，但不能成为核心运行时代码的依赖。
- `apps/`：未来的产品应用，例如桌面客户端。
- `packages/`：未来的共享运行时包，包括插件协议、平台桥接、工作台核心和数据层。
- `docs/`：按 change 归档的迭代文档；从 `docs/README.md` 进入当前 PRD、spec、plan 和 review。

## 当前原型

当前浏览器 Demo 位于：

```text
prototypes/workbench-demo
```

运行方式：

```bash
cd prototypes/workbench-demo
npm install
npm run dev
```

该原型有意和未来核心代码隔离。它用于验证产品形态、工作台布局、插件库行为和视觉方向。原型中出现的安全模块、模型配置等概念不属于 MVP 实现范围。
