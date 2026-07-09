# Task 8 报告：JSON 工具插件

## 改动文件

- `apps/desktop/src/plugins/json/jsonTools.ts`
- `apps/desktop/src/plugins/json/jsonTools.test.ts`
- `apps/desktop/src/plugins/json/JsonToolsPlugin.tsx`
- `apps/desktop/src/workbench/WorkbenchPage.tsx`
- `apps/desktop/src/workbench/WorkbenchPage.test.tsx`
- `apps/desktop/src/app/app.css`

## TDD 证据

1. 先新增 `apps/desktop/src/plugins/json/jsonTools.test.ts`，并补充 `WorkbenchPage` 的 JSON 插件集成测试。
2. 首次运行：

   ```bash
   npm run test --workspace apps/desktop -- --run src/plugins/json/jsonTools.test.ts
   ```

   失败，错误为：

   ```text
   Failed to resolve import "./jsonTools" from "src/plugins/json/jsonTools.test.ts". Does the file exist?
   ```

3. 在失败用例约束下实现 `jsonTools.ts`、`JsonToolsPlugin.tsx`，并将工作台中的 JSON 占位卡片替换为真实插件。
4. 补测通过后，修复 `jsonTools.test.ts` 中联合类型收窄不足导致的 `tsc` 构建错误，再次执行完整验证。

## 运行命令和结果

### 1. JSON 工具目标测试

```bash
npm run test --workspace apps/desktop -- --run src/plugins/json/jsonTools.test.ts
```

结果：通过，`1` 个测试文件，`4` 条测试全部通过。

### 2. 桌面端全量测试

```bash
npm run test --workspace apps/desktop -- --run
```

结果：通过，`6` 个测试文件，`53` 条测试全部通过。

### 3. 桌面端构建

```bash
npm run build --workspace apps/desktop
```

结果：通过，`tsc` 和 `vite build` 均成功完成。

## 对抗性审查结论

- JSON 输入和输出只保存在 `JsonToolsPlugin` 本地 React state 中，没有写入 `AppState`、`packages/storage`、diagnostics 或日志。
- `格式化` 调用 `formatJson`，`压缩` 调用 `compressJson`，行为与 task brief 一致。
- 解析失败时仅更新错误信息，不覆盖用户输入，也不覆盖上一份合法输出。
- `复制输出` 在输出为空时禁用，点击时通过 `platform.writeClipboard(output)` 写入剪贴板。
- 本次未接入 AI、API Key、插件市场、第三方插件加载，也未触碰健康提醒和二维码业务逻辑。
- 正式代码未引用 `prototypes/`。
- UI 保持在工作台插件卡片内部的紧凑工具面板形态，没有引入卡中卡结构。

## concerns

- 无。

## 复审修复更新

### 本次新增/修改文件

- `apps/desktop/src/plugins/json/JsonToolsPlugin.tsx`
- `apps/desktop/src/plugins/json/JsonToolsPlugin.test.tsx`
- `apps/desktop/src/app/app.css`
- `.superpowers/sdd/task-8-report.md`

### 修复内容

1. JSON 输入/输出响应式堆叠
   - 为 `.plugin-card__body--json` 增加 `container-type: inline-size;`
   - 保持默认双栏：

     ```css
     .json-tools__panes {
       grid-template-columns: repeat(2, minmax(0, 1fr));
     }
     ```

   - 在窄卡片下切为单列：

     ```css
     @container (max-width: 560px) {
       .json-tools__panes {
         grid-template-columns: minmax(0, 1fr);
       }
     }
     ```

   - 该规则以卡片内容区宽度为判断依据，不使用 JS 测窗口宽度，也不影响健康提醒样式。

2. 非法 JSON 错误位置
   - 将错误提示移动到输入 pane 内部，紧跟 `JSON 输入` 的 `textarea` 下方。
   - 解析失败时继续保留用户输入和上一份合法输出。
   - 输出区和 `复制输出` 行为保持不变。

### 复审补测

- 新增 `apps/desktop/src/plugins/json/JsonToolsPlugin.test.tsx`
  - 断言先产生合法输出，再输入非法 JSON 并点击 `格式化` 后：
    - 错误提示出现在输入 pane 内；
    - 错误节点是输入 `textarea` 的紧邻下一个元素；
    - 上一份合法输出仍保留。
  - 断言组件渲染了 `JSON 输入` 在前、`JSON 输出` 在后的 panes 容器结构。

### jsdom 布局验证边界

- `jsdom` 不执行真实 container query 布局，因此本次没有用它断言最终像素布局。
- 为避免“永久双列回退”，本报告直接列出实际样式选择器与规则：
  - `.plugin-card__body--json { container-type: inline-size; }`
  - `.json-tools__panes { grid-template-columns: repeat(2, minmax(0, 1fr)); }`
  - `@container (max-width: 560px) { .json-tools__panes { grid-template-columns: minmax(0, 1fr); } }`

### 更新后的运行命令和结果

1. `npm run test --workspace apps/desktop -- --run src/plugins/json/jsonTools.test.ts`
   - 结果：通过，`1` 个测试文件，`4` 条测试通过。
2. `npm run test --workspace apps/desktop -- --run`
   - 结果：通过，`7` 个测试文件，`55` 条测试通过。
3. `npm run build --workspace apps/desktop`
   - 结果：通过，`tsc` 和 `vite build` 均成功完成。
