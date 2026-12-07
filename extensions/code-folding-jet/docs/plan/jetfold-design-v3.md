# JetFold（Code Folding Jet）开发设计文档（v3 终版）

> **文档版本**：`v3`（基于 `extensions/code-folding/docs/plan/code-folding-design-v2.md` 评审收敛）  
> **扩展目录**：`extensions/code-folding-jet`（独立目录，不干扰 `extensions/code-folding`）  
> **扩展名称**：`JetFold`（包名 `code-folding-jet`，配置前缀 `jetfold.*`）  
> **状态**：已确认，按此进入 P0 实现

---

## 1. 已确认的核心目标与 P0 范围

结合团队评审结论，P0 聚焦**“快速跑通、解决最痛场景、覆盖 14+ 主力语言”**：

1. **第一痛点：从长代码块底部一键折叠（无需翻回顶部）**
   - 因 VS Code API 不允许在左侧 gutter 结束行挂载可点击事件，JetFold **同时实现两种底部折叠展示方案 + 悬停兜底 + 快捷键**，由配置 `jetfold.bottomFold.mode` 交给用户自由切换：
     - `codelens`（默认）：对超过行数阈值（默认 ≥ 15 行）的代码块，在闭合行 `}` 下方空行（无空行则在闭合行上方）展示单点按钮 `⌃ Fold <name> (N lines)`，**鼠标左键单点即折**。
     - `inlayHint`：在闭合行 `}` 行尾同行显示轻量标签 `⌃ Fold <name> (NL)`，**零额外行高**，支持 `Ctrl/Cmd + 左键` 折叠或悬停卡片左键单点折叠。
     - `both`：同时启用 CodeLens 与 InlayHint。
     - `hoverOnly`：零视觉占位，鼠标悬停到闭合行时在 Hover 卡片顶部提供单点折叠链接。
     - `off`：关闭底部折叠 UI。
   - **视口自动回正**：从底部折叠后自动 `revealRange` 平滑定位到折叠块起始行，防止视野跳飞。

2. **第二痛点：快速一键折叠 / 展开全部**
   - 在编辑器右上角标题栏（`editor/title`）提供单点图标按钮（可配置显隐）：
     - `全部折叠`（`$(collapse-all)`）
     - `全部展开`（`$(expand-all)`）
     - `折叠当前代码块`（`$(fold-up)`）
     - `按类别折叠…`（`$(list-filter)`）

3. **多语言全覆盖（14+ 主力语言）**
   - 目标语言：`Java`、`JavaScript / TypeScript`、`Vue`、`JSON`、`YAML`、`Markdown`、`XML / HTML`、`SQL`、`Python`、`Go`、`Rust`、`C`、`C#`、`C++`。
   - **分层策略**：
     - **跨语言通用层（覆盖全部 14+ 语言）**：底部折叠、一键全折/全展、方法体默认折叠复用 VS Code `executeFoldingRangeProvider` + `executeDocumentSymbolProvider`；文件头注释、多行注释、连续单行注释、文档注释、Imports/Include/Use、自定义区域（`<editor-fold>` / `#region`）由多语法表扫描器统一覆盖。
     - **P0 高频专项增强**：
       - `Java`：单行方法（含摘要）、简单 Getter/Setter（含摘要）、内部类、匿名类、连续/多行注解块、多行 JPA `@Query`。
       - `JSON / JSONC`：折叠后行尾展示 key/item 数量 + 首 key 或 `id`/`name` 智能摘要。
       - `Markdown`：Front matter、表格（含行数摘要）、代码块（含语言与行数摘要）、TOC。
       - `YAML / Kubernetes`：EnvVar、ExecAction 折叠与摘要（受 `limitFoldedLength` 截断限制）。

4. **P0 轻量行内折叠（光标移入自动展开）**
   - 首版带上**高收益、规则清晰、低风险**的 3 项行内折叠（均可独立开关）：
     - `Data URIs`（`data:...;base64,...` 超长内联串，默认开启）
     - `Markdown Links`（长链接 URL，默认关闭或可一键开启）
     - `HTML / Vue / JSX style 属性`（超长 `style="..."`，默认关闭或可一键开启）
   - 复杂语义型行内替换（Java 泛型参数、I18n 资源、Helm `values.yaml`、XML entities）留待 P2，不拖慢 P0。

5. **配置界面策略**
   - P0 采用标准 VS Code Settings（完整中英双语 `package.nls.json` / `package.nls.zh-cn.json`）+ 快捷切换命令（底部折叠模式、原生折叠箭头显示方式联动、行内折叠总开关）。
   - P1 再补充 JetBrains 风格分组 Webview 设置页。

---

## 2. 技术架构设计

```text
extensions/code-folding-jet/
├── docs/plan/jetfold-design-v3.md
├── src/
│   ├── extension.ts                     # 入口：注册 Providers / Commands / 事件监听
│   ├── config/
│   │   └── configManager.ts             # 读取 jetfold.* 配置与变更订阅
│   ├── core/
│   │   ├── types.ts                     # 核心类型定义（纯 TS，无 vscode 依赖）
│   │   ├── analysisCache.ts             # 文档分析缓存（按 uri + version）
│   │   ├── visibleRanges.ts             # visibleRanges 间隙推导已折叠行（纯函数）
│   │   ├── bottomFoldResolver.ts        # 闭合行定位、标签提取与去重（纯函数）
│   │   ├── autoFoldController.ts        # 打开自动折叠状态机（单次记忆 + 光标保护）
│   │   ├── summaryDecorator.ts          # 折叠行尾摘要装饰器（视口增量渲染）
│   │   └── inlineFoldDecorator.ts       # 光标感知行内折叠装饰器
│   ├── analyzers/
│   │   ├── languageSyntax.ts            # 14+ 语言注释/导入语法表
│   │   ├── generalAnalyzer.ts           # 跨语言文件头/注释/Imports/<editor-fold>/#region
│   │   ├── javaTokenizer.ts             # 独立轻量 Java 词法扫描器
│   │   ├── javaAnalyzer.ts              # Java 注解/内部类/匿名类/单行方法/Getter/JPA
│   │   ├── jsonAnalyzer.ts              # 容错 JSON/JSONC 结构与摘要提取
│   │   ├── markdownAnalyzer.ts          # Markdown Front matter/表格/代码块/TOC
│   │   ├── yamlK8sAnalyzer.ts           # YAML / K8s EnvVar & ExecAction
│   │   ├── inlineAnalyzer.ts            # Data URI / Markdown URL / HTML style
│   │   └── documentAnalyzer.ts          # 汇总分发入口（纯函数）
│   ├── providers/
│   │   ├── customFoldingProvider.ts     # 仅补充原生缺失折叠区间（非侵入）
│   │   └── bottomFoldProvider.ts        # CodeLens + InlayHint + Hover 三合一底部折叠
│   └── commands/
│       └── foldingCommands.ts           # 一键全折/全展/底部折叠/按类折叠/模式切换
└── tests/
    ├── generalAnalyzer.test.ts
    ├── javaAnalyzer.test.ts
    ├── jsonAnalyzer.test.ts
    ├── markdownYamlInline.test.ts
    └── bottomFoldAndRanges.test.ts
```

---

## 3. 关键防坑设计检查表

- **非侵入 FoldingRangeProvider**：仅输出 `provideRange: true` 的补充区间（`<editor-fold>`、`#region`、文件头、连续注解、连续 `//` 注释、Markdown 表格/Front matter/TOC、K8s EnvVar/ExecAction、Imports），绝不抢占语言服务原生方法/类折叠。
- **自动折叠单次记忆 + 光标保护**：按 `uri` 记录已自动折叠状态，切 Tab 不重复折叠；若用户通过“转到定义”跳转到非首行位置，包含当前光标的区间绝不自动折叠；文档首开光标位于 `(0, 0)` 时仍正常折叠文件头。
- **大文件保护**：超出 `jetfold.maxFileLines`（默认 `20000`）自动跳过深度分析，避免阻塞 Extension Host。
- **底部折叠智能定位**：自动校正 `FoldingRange.end` 与实际闭合符 `}` 相差 1 行的语言服务差异；已折叠的块不重复显示底部控件；折叠后平滑定位到块头。
- **纯逻辑单测覆盖**：所有分析器、间隙推导、底部折叠定位均为无 `vscode` 依赖的纯 TypeScript 模块，全部通过 `node:test` 验证。
