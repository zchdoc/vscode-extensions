# Code Folding 扩展可行性评估与开发设计文档（v2）

> **文档版本**：`v2`  
> **状态**：待评审（供团队评估需求范围与技术方案，确认后再进入编码实现）  
> **目标目录**：`extensions/code-folding`  
> **参考基线**：JetBrains IDE `Editor > General > Code Folding` 配置体系

---

## 1. 结论速览（可行性总评）

**总体结论：核心需求完全可以实现，且具有很高的实用价值与差异化空间；但受限于 VS Code 底层编辑器（Monaco）的扩展 API，无法 100% 像素级复刻 JetBrains 的全部能力，需要按能力边界分层设计。**

| 能力维度 | 可行性 | 说明 |
| --- | --- | --- |
| **打开文件自动默认折叠（Fold by default）** | 🟢 **高（完全可实现）** | VS Code 原生仅支持自动折叠 imports。通过自定义扫描 + `editor.fold` 精准行号折叠，可完整覆盖 General / Java / JS-TS / Markdown / YAML / XML 等绝大多数多行结构。 |
| **折叠后摘要预览（JSON key 数、首 key、EnvVar 摘要等）** | 🟢 **高（差异化亮点）** | VS Code 原生折叠后只显示 `...`。通过监听 `visibleRanges` 隐藏间隙 + 行尾 `TextEditorDecorationType`，可无副作用地展示 `{ id: 101 · 5 keys }`、`FOO=bar` 等高信息量摘要。 |
| **补充原生缺失的折叠区间** | 🟢 **高（完全可实现）** | 通过 `FoldingRangeProvider` 补充 JetBrains `<editor-fold>`、连续注解块、文件头注释、连续 `//` 注释、Markdown 表格、YAML EnvVar 等。 |
| **行内局部折叠（Inline Folding）** | 🟠 **中（实验性模拟）** | VS Code 的 `FoldingRange` 仅支持**整行级**折叠，不支持单行内折叠。可通过 Decoration 隐藏文本 + 光标移入自动展开模拟（适合 Data URI、Markdown 链接、HTML `style`），但存在轻微选区/多光标边缘瑕疵。 |
| **底部折叠箭头 / 语义语法重写** | 🔴 **不可行 / 不建议** | 如 `Show bottom arrows`（VS Code 无法在 gutter 绘制可点击折叠箭头）、`Replace 'var' with inferred type`（建议用 LSP Inlay Hints）、Java 8 前匿名类重写为 Lambda 语法（ROI 极低且 API 不支持）。 |

---

## 2. 为什么 VS Code 自带折叠不好用？（痛点拆解）

结合日常开发（尤其是 Java/Spring、前端 TS、JSON/YAML 配置文件场景）与 JetBrains 对比，VS Code 原生折叠的核心短板集中在 5 点：

1. **缺乏“按类型默认折叠”能力**：原生仅有 `editor.foldingImportsByDefault`，无法在打开文件时自动收起冗长的文件头 License、Javadoc/JSDoc、注解块、方法体、Markdown Front Matter 等。
2. **折叠后信息密度极低**：折叠 JSON 对象、YAML 列表项或单行 getter/setter 后，只剩一个光秃秃的 `{ ...`，无法一眼识别该块的语义（例如哪个 `id`/`name`、包含多少 key）。
3. **不兼容 JetBrains 生态习惯**：大量 Java/TS 老项目使用 `//<editor-fold desc="..."> ... //</editor-fold>`，VS Code 默认不识别。
4. **折叠粒度不统一且常有遗漏**：如连续多行的 Spring/Swagger 注解、文件头注释、连续 `//` 注释块、Markdown 表格等，经常没有折叠入口或需要手动选区折叠。
5. **配置分散、缺少按语义的快捷管理**：VS Code 的折叠设置零散且没有按语言/语义分组的可视化开关面板，也没有一键“仅折叠所有注解 / 仅折叠所有方法体 / 仅折叠所有 Getter/Setter”的精细命令。

---

## 3. JetBrains 截图全量能力逐项可行性评估

以下严格对照所提供的 JetBrains `Editor > General > Code Folding` 截图，将全部配置项逐一拆解并标注实现方案与建议优先级（`P0` 首版必做 / `P1` 二期扩展 / `P2` 可选实验 / `不做` 不建议实现）。

### 3.1 顶部通用 UI 控件

| JetBrains 配置项 | 可行性 | VS Code 技术实现方式 | 建议优先级 |
| --- | --- | --- | --- |
| `Show code folding arrows` (`On mouse hover` / `Always`) | 🟢 原生已有 | 直接映射并双向同步 VS Code 内置项 `editor.showFoldingControls`（`mouseover` / `always` / `never`）与 `editor.folding`。不在插件里重复造轮子，但可在统一设置面板中直接操作。 | **P0** |
| `Show bottom arrows` | 🔴 API 硬限制 | VS Code 仅支持在折叠起始行渲染可点击箭头，扩展无法在结束行 gutter 注入可点击折叠控件（`gutterIconPath` 不可点击，CodeLens 会多占一行破坏排版）。**替代方案**：提供“在块尾快速折叠当前块”命令/快捷键（封装 `editor.fold`）。 | **不做**（提供快捷命令替代） |

### 3.2 General（跨语言通用默认折叠）

| JetBrains 配置项 | 可行性 | VS Code 技术实现方式 | 建议优先级 |
| --- | --- | --- | --- |
| `File header` | 🟢 完全可行 | 识别文件起始处（`package` / `import` / 首条有效代码前）的块注释或连续行注释，提供折叠范围并在打开时自动折叠。 | **P0** |
| `Imports` | 🟢 完全可行 | 优先复用语言服务的 `FoldingRangeKind.Imports`（或调用 `editor.foldAllImports`）；对缺少语言服务的语言由内置扫描器兜底识别连续 `import`/`require`/`using` 块。 | **P0** |
| `Documentation comments` | 🟢 完全可行 | 识别 `/** ... */`（Java/JS/TS/PHP/CSS）、Python docstring、C#/Rust 连续 `///` 文档注释并支持自动折叠。 | **P0** |
| `Method bodies` | 🟢 完全可行 | 通过 `vscode.executeDocumentSymbolProvider` 获取 `Method` / `Function` / `Constructor` 符号范围（跨语言通用），辅以轻量词法扫描器在无 LSP 时兜底，自动折叠方法体起始行。 | **P0** |
| `Custom folding regions` | 🟢 完全可行 | 通过 `FoldingRangeProvider` 识别 `//<editor-fold desc="..."> ... //</editor-fold>`、`#region/#endregion`、`// region ... // endregion` 等自定义区间，并支持打开时自动折叠 + 行尾显示 `desc` 标题摘要。 | **P0** |

### 3.3 Java

| JetBrains 配置项 | 可行性 | VS Code 技术实现方式 | 建议优先级 |
| --- | --- | --- | --- |
| `One-line methods` | 🟢 可行（含摘要增强） | 识别方法体仅含单条语句的多行方法，折叠方法体，并通过折叠行尾装饰器展示单行语句预览（如 `{ return foo; }`）。 | **P0** |
| `Simple property accessors` | 🟢 可行（含摘要增强） | 识别标准单语句 getter / setter 方法，支持自动折叠 + 行尾展示简洁摘要。 | **P0** |
| `Inner classes` | 🟢 完全可行 | 识别类内部的嵌套类/静态内部类/枚举/接口定义并自动折叠。 | **P0** |
| `Anonymous classes` | 🟢 完全可行 | 识别多行 `new Type(...) { ... }` 匿名内部类块并自动折叠。 | **P0** |
| `Annotations` | 🟢 完全可行 | 识别单个多行注解（如 `@Operation(...)`、`@RequestMapping(...)`）以及连续堆叠的多个注解块并支持折叠（Spring 项目极高频痛点）。 | **P0** |
| `End of line comments sequence` | 🟢 完全可行 | 识别连续 2 行及以上的 `//` 注释块，补充 `FoldingRange` 并支持自动折叠。 | **P0** |
| `Multiline comments` | 🟢 完全可行 | 识别非 Javadoc 的 `/* ... */` 多行注释块并支持自动折叠。 | **P0** |
| `@SuppressWarnings` | 🟡 多行原生 / 🟠 单行装饰 | 多行写法走原生行折叠；单行 `@SuppressWarnings("...")` 可选采用光标感知的行内装饰折叠。 | **P1 / P2** |
| `Generic constructor and method parameters` | 🟠 实验性模拟 | 属于单行内文本替换（将 `<String, List<User>>` 隐藏显示为 `<>`），需用行内 Decoration 模拟，易影响编辑光标定位。建议放实验性开关。 | **P2（实验）** |
| `I18n strings` | 🟠 需独立索引体系 | 需解析 `.properties` 国际化文件并在代码中行内替换显示翻译文本，更接近 `i18n-ally` 领域而非纯代码折叠。建议不在前期强耦合，后续视需求决定。 | **P2 / 暂缓** |
| `"Closures" (anonymous classes implementing one method, before Java 8)` | 🔴 不建议 | 需要在视图层把多行匿名类“重写渲染”为 Lambda 语法，VS Code API 不支持无损跨行语义重写，且现代 Java 8+ 已原生使用 Lambda，投入产出比极低。 | **不做** |
| `Replace 'var' with inferred type` | 🔴 不建议 | 需要完整 Java 类型推导且要替换原词 `var`；VS Code 中 Red Hat Java 的 **Inlay Hints** 已原生提供类型提示，强行隐藏 `var` 会破坏光标编辑体验。 | **不做**（文档引导开启原生 Inlay Hints） |

### 3.4 JavaScript / TypeScript

| JetBrains 配置项 | 可行性 | VS Code 技术实现方式 | 建议优先级 |
| --- | --- | --- | --- |
| `One-line functions in JavaScript and TypeScript` | 🟢 可行（含摘要增强） | 识别单语句函数体 / 箭头函数体，行折叠 + 行尾摘要预览。 | **P1** |
| `Object literals` | 🟢 完全可行 | 识别多行对象字面量 `{ ... }`（可配置最小行数阈值，避免把 2 行小对象全折掉导致过度折叠）。 | **P1** |
| `Array literals` | 🟢 完全可行 | 识别多行数组字面量 `[ ... ]`（同样建议支持最小行数阈值，并在折叠行尾显示元素数量预览如 `[... 12 items]`）。 | **P1** |
| `XML literals` | 🟢 完全可行 | 适配 JSX / TSX 中的多行标签块。 | **P1** |

### 3.5 JSON（强烈推荐放入 P0 的高感知亮点！）

| JetBrains 配置项 | 可行性 | VS Code 技术实现方式 | 建议优先级 |
| --- | --- | --- | --- |
| `Show key count in folded JSON` | 🟢 高可行性 | 监听 `visibleRanges` 检测折叠的 JSON 对象/数组行，解析 AST/结构后在折叠行尾渲染装饰，例如 `· 8 keys` / `· 15 items`。不遮挡原文本，零光标副作用。 | **P0** |
| `Show the first key in folded JSON` | 🟢 高可行性 | 严格复刻 JetBrains 语义：勾选时始终显示对象的第一个 key-value 预览；未勾选时优先寻找 `"id"` 或 `"name"` 字段作为对象摘要展示（如 `{ "id": "u_001" · 6 keys }`）。 | **P0** |

### 3.6 JPA QL & SQL

| JetBrains 配置项 | 可行性 | VS Code 技术实现方式 | 建议优先级 |
| --- | --- | --- | --- |
| `JPA Queries` | 🟢 多行可行 | 识别 `@Query` 注解中的多行字符串 / Java Text Block `""" ... """` / `@NamedQuery` 进行折叠。 | **P1** |
| `SQL: Put underscores inside numeric literals (6-digit or longer)` | 🟡 装饰器可模拟 | 本质是视觉数字分组美化（如 `1000000` 显示为 `1_000_000`），可用正则匹配 SQL 数字字面量并通过 `before` 装饰器插入轻量视觉分隔符（不改真实文本）。 | **P2** |

### 3.7 Kubernetes & YAML

| JetBrains 配置项 | 可行性 | VS Code 技术实现方式 | 建议优先级 |
| --- | --- | --- | --- |
| `EnvVar definitions in YAML files` | 🟢 可行（含摘要增强） | 识别 K8s YAML 中 `- name: XXX` + `value:` / `valueFrom:` 结构，折叠为单行并在行尾展示摘要（如 `DB_HOST=10.0.0.1`）。 | **P1** |
| `ExecAction definitions in YAML files` | 🟢 可行（含摘要增强） | 识别 K8s YAML 中 `exec: / command:` 探针结构，折叠并在行尾展示拼接命令摘要。 | **P1** |
| `YAML: Limit folded keys and values to [N] characters` | 🟢 完全可行 | 作为 YAML/K8s 折叠摘要装饰器的统一长度截断配置（默认 `20` 字符）。 | **P1** |
| `Value references in Helm templates` | 🟠 需解析 Helm 上下文 | 需查找并解析同 Chart 下的 `values.yaml` 并在模板 `{{ .Values.xxx }}` 处行内显示值。属于 Helm 专用能力，建议延后到 P2。 | **P2** |

### 3.8 Markdown

| JetBrains 配置项 | 可行性 | VS Code 技术实现方式 | 建议优先级 |
| --- | --- | --- | --- |
| `Collapse front matter` | 🟢 完全可行 | 识别文件顶部 YAML/TOML Front Matter（`--- ... ---` / `+++ ... +++`），补充折叠范围并自动折叠。 | **P1** |
| `Collapse tables` | 🟢 完全可行 | 识别 Markdown 管道表格块（表头 + 分隔行 + 数据行），补充 `FoldingRange`（原生常缺失）并支持自动折叠 + 行尾显示 `N rows`。 | **P1** |
| `Collapse code fences` | 🟢 完全可行 | 识别围栏代码块 ` ```...``` ` / `~~~...~~~`，支持打开自动折叠 + 显示语言与行数摘要。 | **P1** |
| `Collapse table of contents` | 🟢 完全可行 | 识别 `<!-- TOC --> ... <!-- /TOC -->` 或目录标题区段并自动折叠。 | **P1** |
| `Collapse links` | 🟠 光标感知行内折叠 | 将 `[标题](https://very-long-url...)` 中的 URL 部分用行内 Decoration 折叠为 `[标题](…)`；**光标移至该行时自动展开**，移开恢复折叠。 | **P1（可选开关）** |

### 3.9 XML / HTML

| JetBrains 配置项 | 可行性 | VS Code 技术实现方式 | 建议优先级 |
| --- | --- | --- | --- |
| `XML tags` | 🟢 完全可行 | 识别多行 XML/HTML 标签节点，支持按配置自动折叠。 | **P1** |
| `Data URIs` | 🟠 光标感知行内折叠 | 识别 `data:image/...;base64,...` 超长内联数据并折叠为 `data:image/png;base64,…`（极大缓解超长行阅读灾难，光标移入自动展开）。 | **P1** |
| `HTML 'style' attribute` | 🟠 光标感知行内折叠 | 识别超长 `style="..."` 属性并折叠为 `style="…"`，光标移入自动展开。 | **P1** |
| `XML entities` | 🟠 实验性模拟 | 将 `&amp;` 等实体行内渲染为 `&`，实用性较低且容易导致编辑困惑。 | **P2（实验）** |

---

## 4. 核心技术架构与关键难题解决方案

### 4.1 总体架构设计

遵循本仓库 `vscode-extensions` 的轻量、高可靠、零重型运行时依赖原则（参考 `extensions/endpoint-finder`），整体分为 5 层：

```mermaid
flowchart TD
    UI["交互层: VS Code Settings / JetBrains 风格 Webview 设置页 / 命令面板"] --> Config["配置中心 ConfigManager"]
    Config --> Orch["折叠编排器 FoldingOrchestrator"]

    subgraph Engines ["三大执行引擎"]
        Provider["1. 增量折叠范围引擎\nCustomFoldingRangeProvider"]
        AutoFold["2. 打开自动折叠引擎\nAutoFoldController"]
        Decorator["3. 视觉增强引擎\nFoldSummaryDecorator & InlineFoldDecorator"]
    end

    Orch --> Provider
    Orch --> AutoFold
    Orch --> Decorator

    subgraph Analyzers ["多语言文档分析层（带版本缓存）"]
        Cache["DocumentAnalysisCache\n按 uri + version 缓存"]
        LSP["VS Code DocumentSymbol 适配层"]
        Parsers["轻量自研扫描器\nGeneral / Java / JS-TS / JSON / YAML / Markdown / XML"]
    end

    Provider --> Cache
    AutoFold --> Cache
    Decorator --> Cache
    Cache --> LSP
    Cache --> Parsers
```

### 4.2 关键技术难题与防坑设计（核心设计亮点）

#### 难题 1：如何避免与语言服务（如 Red Hat Java / TS 内置服务）的折叠冲突？
- **痛点**：VS Code 若多个插件注册 `FoldingRangeProvider`，可能发生范围重叠，或者用户需要手动改 `editor.defaultFoldingRangeProvider` 才能生效，侵入性太强。
- **方案（增量补充 + 非侵入优先）**：
  1. 对于语言服务**已经稳定提供**的基础语法折叠（如方法体、类、JSON 对象、代码块），本插件在“自动折叠”时只需计算出目标起始行，直接调用 `editor.fold({ selectionLines })`，无需替换原生 Provider。
  2. 本插件的 `FoldingRangeProvider` **仅负责补充原生缺失或增强的区域**（如 JetBrains `<editor-fold>`、连续注解块、文件头注释、连续 `//` 注释、Markdown 表格、K8s EnvVar 块等）。
  3. 针对无语言服务的纯文本/轻量打开场景，可由设置开关控制是否启用内置语法范围兜底。

#### 难题 2：打开文件自动折叠的时机控制与“防反复打扰”
- **痛点 A（LSP 冷启动延迟）**：文件刚打开时，Java LSP（`jdtls`）可能尚未返回折叠范围或文档符号，立刻调用 `editor.fold` 会失败。
- **痛点 B（打断用户操作）**：用户手动展开了某个方法，切去另一个 Tab 再切回来，如果再次触发自动折叠，体验会非常糟糕。
- **痛点 C（跳转定义被折叠）**：用户 `Ctrl+Click` 跳转到某文件第 120 行的某个方法内部，若自动把该方法折叠了，光标会突然弹到方法头！
- **方案（状态机 + 光标保护）**：
  1. **单次折叠记忆**：维护 `foldedDocumentState: Map<string, FoldState>`（按 `document.uri.toString()` 记录），每个打开的文件仅首次执行自动折叠；切回 Tab 不重复折叠（关闭文件后可根据配置决定是否重置，或提供手动“重新应用默认折叠”命令）。
  2. **两阶段自动折叠**：
     - 阶段 1（即时，<30ms）：纯词法/结构扫描可确定的规则（File header、Imports、注释、`<editor-fold>`、注解、JSON/YAML/Markdown）立刻折叠。
     - 阶段 2（LSP 补齐，防抖重试 1~2 次）：若启用了依赖符号树的规则（如跨语言 Method bodies），等待 `DocumentSymbol` 就绪后补折遗漏行。
  3. **光标与选区安全保护（Cursor Guard）**：执行自动折叠前，过滤掉**包含当前光标所在行或选区**的所有折叠区间！例如跳转进入某方法第 120 行时，该方法及其外层类绝不被自动折叠，其余无关方法正常折叠。

#### 难题 3：如何在 VS Code 中精准实现“折叠后行尾摘要”（JSON / YAML / 单行方法）？
- **痛点**：VS Code 没有 `onDidFoldRange` 回调，也无法修改折叠后 `...` 本身的文字。
- **方案（`visibleRanges` 间隙检测 + 视口级增量渲染）**：
  1. 监听 `vscode.window.onDidChangeTextEditorVisibleRanges`（叠加 80ms 防抖）。
  2. 当且仅当某编辑器中出现两个相邻可见区间 `r[i]` 与 `r[i+1]` 满足 `r[i+1].start.line > r[i].end.line + 1` 时，说明第 `r[i].end.line` 行正处于**折叠态**，且折叠隐藏的范围是 `[r[i].end.line + 1, r[i+1].start.line - 1]`！
  3. 从 `DocumentAnalysisCache` 查询 `startLine = r[i].end.line` 的语义摘要元数据（例如 JSON 对象的 `keyCount` + `id/name/firstKey`、YAML 的 `FOO=bar`、Java 单行方法体、`<editor-fold>` 的 `desc`）。
  4. 仅针对**当前可见视口内处于折叠态的行**应用 `TextEditorDecorationType` 的 `after` 装饰（低对比度主题色 `editorCodeLens.foreground` + 圆角微背景），大文件（如 10MB JSON）下依然保持毫秒级流畅，且完全不影响行内编辑与选区。

#### 难题 4：行内折叠（Inline Folding）的编辑体验保护
- 仅用于可选开启的局部折叠场景（Data URI、Markdown 链接 URL、HTML `style` 属性等）。
- 监听 `onDidChangeTextEditorSelection`：只要用户的任意光标/选区进入该行（或该 range），立即取消该项的隐藏装饰并完整显示原文；光标移出后恢复折叠。
- 所有实验性行内折叠功能均提供独立总开关，默认关闭（或仅对 Data URI 等超长无歧义场景默认开启），确保主路径零副作用。

#### 难题 5：大文件性能与安全边界
- 引入最大文件行数/体积保护阈值（如默认 `maxFileLines: 20000` / `maxFileSizeKB: 2048`），超大压缩文件自动跳过深度解析，防止阻塞 Extension Host。
- 所有文本扫描器采用**纯 TypeScript 单遍状态机/词法扫描**（复用 `endpoint-finder` 的 `javaTokenizer` 思路，甚至可将公共 Java 分词能力抽离到 `packages/shared`），避免脆弱的回溯正则导致 ReDoS 卡死。

---

## 5. 功能与交互设计

### 5.1 命令清单（Command Palette & 快捷键友好）

| 命令 ID | 标题（中/英） | 用途 |
| --- | --- | --- |
| `codeFolding.openSettings` | Code Folding: 打开设置面板 / Open Settings | 打开 JetBrains 风格分组勾选配置页（Webview） |
| `codeFolding.applyDefaultFolding` | Code Folding: 重新应用默认折叠 / Apply Default Folding | 手动对当前文件重新执行“默认折叠”规则 |
| `codeFolding.foldByCategory` | Code Folding: 按类别折叠… / Fold by Category… | QuickPick 选择：文件头 / Imports / 注释 / 文档注释 / 方法体 / 注解 / 内部类 / 自定义区域等 |
| `codeFolding.unfoldByCategory` | Code Folding: 按类别展开… / Unfold by Category… | 按类别精准展开 |
| `codeFolding.foldCurrentBlock` | Code Folding: 折叠当前所在代码块 / Fold Enclosing Block | 弥补缺少底部箭头，在长方法末尾一键折叠外层块 |
| `codeFolding.toggleInlineFolding` | Code Folding: 切换行内折叠 / Toggle Inline Folding | 一键临时开关行内折叠，方便排查/编辑 |
| `codeFolding.toggleAutoFoldForFile` | Code Folding: 启用/禁用当前文件自动折叠 | 将当前文件或 glob 模式加入排除列表 |

### 5.2 配置设计（Settings Schema）

所有配置项全部落地在标准 VS Code `contributes.configuration` 中（前缀暂定 `codeFolding.*`），确保原生支持：
- 用户级 / 工作区级 `.vscode/settings.json` 覆盖
- Settings Sync 跨设备同步
- 中英双语描述（`package.nls.json` + `package.nls.zh-cn.json`）

结构示例：
```jsonc
{
  // 总开关与性能保护
  "codeFolding.enabled": true,
  "codeFolding.autoFoldOnOpen": true,
  "codeFolding.protectCursorOnAutoFold": true,
  "codeFolding.excludePatterns": ["**/dist/**", "**/node_modules/**", "**/*.min.*"],
  "codeFolding.maxFileLines": 20000,

  // General
  "codeFolding.general.fileHeader": true,
  "codeFolding.general.imports": true,
  "codeFolding.general.documentationComments": false,
  "codeFolding.general.methodBodies": false,
  "codeFolding.general.customFoldingRegions": false,

  // Java
  "codeFolding.java.oneLineMethods": true,
  "codeFolding.java.simplePropertyAccessors": false,
  "codeFolding.java.innerClasses": false,
  "codeFolding.java.anonymousClasses": false,
  "codeFolding.java.annotations": false,
  "codeFolding.java.endOfLineCommentsSequence": false,
  "codeFolding.java.multilineComments": false,

  // JSON（视觉摘要增强）
  "codeFolding.json.showKeyCount": true,
  "codeFolding.json.showFirstKey": false,
  "codeFolding.json.preferredSummaryKeys": ["id", "name", "title"],

  // JavaScript / TypeScript
  "codeFolding.javascript.oneLineFunctions": false,
  "codeFolding.javascript.objectLiterals": false,
  "codeFolding.javascript.arrayLiterals": false,
  "codeFolding.javascript.xmlLiterals": false,
  "codeFolding.javascript.minLiteralLines": 4,

  // Markdown / YAML / K8s / XML
  "codeFolding.markdown.collapseFrontMatter": true,
  "codeFolding.markdown.collapseTables": false,
  "codeFolding.markdown.collapseCodeFences": false,
  "codeFolding.markdown.collapseToc": true,
  "codeFolding.markdown.collapseLinks": false,
  "codeFolding.yaml.limitFoldedLength": 20,
  "codeFolding.kubernetes.envVar": true,
  "codeFolding.kubernetes.execAction": true,
  "codeFolding.xml.tags": false,
  "codeFolding.xml.dataUris": true,
  "codeFolding.xml.htmlStyleAttribute": false
}
```

### 5.3 JetBrains 风格分组配置面板（建议增强）

由于配置项超过 30 个，VS Code 默认设置页会显得冗长平铺。建议提供一个轻量 Webview 设置页（可通过命令面板或侧边栏/状态栏进入）：
- 布局高度参考 JetBrains `Editor > General > Code Folding` 的分组树形勾选样式；
- 顶部直接联动 VS Code 原生 `editor.showFoldingControls`（悬停显示 / 始终显示 / 关闭）；
- 每个选项旁边提供简短示例或“生效范围”说明，且明确标识 `实验性` 项；
- 支持一键“应用到当前文件预览”，用户勾选后立刻看到真实折叠效果；
- 数据不另存私有文件，全部通过 `vscode.workspace.getConfiguration()` 读写标准设置（可切换写入 User 或 Workspace）。

---

## 6. 建议的工程目录结构（对齐 Monorepo 规范）

与 `extensions/endpoint-finder` 保持一致的工程约定（TypeScript 5.9、pnpm workspace、VS Code `^1.90.0`、`node:test` 单测、中英双语 NLS）：

```text
extensions/code-folding/
├── docs/
│   ├── plan/
│   │   └── code-folding-design-v2.md
│   └── prompt/
├── resources/
│   ├── icon.png
│   └── settings-panel/            # JetBrains 风格配置 Webview 静态资源
├── src/
│   ├── extension.ts               # 扩展入口、事件订阅与资源释放
│   ├── config/
│   │   └── configManager.ts       # 配置读取、变更监听与原生配置联动
│   ├── core/
│   │   ├── types.ts               # 折叠项元数据、分类枚举、摘要结构
│   │   ├── analysisCache.ts       # 文档分析结果缓存（按 uri + version）
│   │   ├── foldingOrchestrator.ts # 编排 Provider / AutoFold / Decorator
│   │   ├── autoFoldController.ts  # 打开自动折叠状态机 + 光标保护
│   │   ├── customFoldingProvider.ts # 补充缺失 FoldingRange 的 Provider
│   │   ├── summaryDecorator.ts    # visibleRanges 折叠态检测 + 行尾摘要渲染
│   │   └── inlineFoldDecorator.ts # 光标感知行内折叠渲染（P1/P2）
│   ├── analyzers/
│   │   ├── analyzerRegistry.ts    # 按 languageId 分发分析器
│   │   ├── generalAnalyzer.ts     # 文件头、Imports、文档注释、Custom Region
│   │   ├── symbolMethodAnalyzer.ts# 基于 DocumentSymbol 的跨语言方法体分析
│   │   ├── javaAnalyzer.ts        # Java 专项分析（单行方法/Getter/注解/内部类等）
│   │   ├── jsTsAnalyzer.ts        # JS/TS/JSX/TSX 专项分析
│   │   ├── jsonAnalyzer.ts        # JSON 对象/数组 key 计数与摘要提取
│   │   ├── markdownAnalyzer.ts    # Front matter/表格/代码块/TOC/链接
│   │   ├── yamlK8sAnalyzer.ts     # YAML 与 K8s EnvVar / ExecAction
│   │   └── xmlHtmlAnalyzer.ts     # XML 标签 / Data URI / style 属性
│   ├── commands/
│   │   └── foldingCommands.ts     # 手动按类折叠/展开、应用默认折叠等命令
│   └── ui/
│       └── settingsPanel.ts       # JetBrains 风格 Webview 设置面板
├── tests/
│   ├── generalAnalyzer.test.ts
│   ├── javaAnalyzer.test.ts
│   ├── jsonAnalyzer.test.ts
│   ├── markdownAnalyzer.test.ts
│   ├── yamlK8sAnalyzer.test.ts
│   └── visibleRanges.test.ts      # 折叠区间间隙推导纯函数测试
├── package.json
├── package.nls.json
├── package.nls.zh-cn.json
├── tsconfig.json
├── tsconfig.test.json
├── README.md
└── README.zh-cn.md
```

> **Monorepo 复用建议**：`extensions/endpoint-finder/src/javaTokenizer.ts` 已具备稳定的 Java 词法扫描基础，后续进入实现阶段时，可评估是否将其抽象至 `packages/shared` 供两个扩展共享（在获得确认后再决定是否重构，不擅动已有文件）。

---

## 7. 分阶段迭代路线图（Roadmap）

为了尽快做出**立即可用、体感提升最大**的版本，建议分三期推进：

### Phase 1（P0 — MVP 首版，核心痛点闭环）
- **核心引擎**：`DocumentAnalysisCache` + `AutoFoldController`（含单次记忆与光标保护）+ `CustomFoldingRangeProvider` + `SummaryDecorator`（折叠行尾摘要）。
- **General 全套**：File header、Imports、Documentation comments、Method bodies（支持 LSP + 兜底）、Custom folding regions（`<editor-fold>` + `#region`）。
- **Java 核心**：One-line methods（含摘要）、Simple property accessors（含摘要）、Inner classes、Anonymous classes、Annotations、End-of-line comments sequence、Multiline comments。
- **JSON 亮点增强**：Show key count + Show first key（默认智能展示 `id` / `name`）。
- **基础交互**：按类别折叠/展开命令、重新应用默认折叠、折叠当前块命令、完整中英配置项、基础单测覆盖。

### Phase 2（P1 — 多语言扩展与可视化设置）
- **JetBrains 风格 Webview 设置面板**（含联动原生 `editor.showFoldingControls` 与实时生效预览）。
- **JavaScript / TypeScript**：One-line functions、Object literals、Array literals、JSX/XML literals。
- **Markdown**：Front matter、Tables（含行数摘要）、Code fences、TOC、光标感知 Links 行内折叠。
- **YAML & Kubernetes**：EnvVar / ExecAction 折叠与摘要、摘要长度截断配置。
- **XML / HTML**：XML tags、光标感知 Data URIs & `style` 属性行内折叠。
- **JPA QL**：多行 `@Query` 折叠。

### Phase 3（P2 — 进阶与实验性增强）
- **实验性行内增强**：Java `@SuppressWarnings` / 泛型参数行内折叠、SQL 长数字下划线视觉分组、XML entities。
- **自定义规则能力**：允许用户配置自定义折叠正则规则（例如折叠日志块、折叠特定注解/宏）。
- **可选生态能力评估**：Helm `values.yaml` 引用预览、Java I18n 字符串预览（视是否需要与 `i18n-ally` 等插件区分定位）。

---

## 8. 竞品参考与差异化定位

VS Code Marketplace 上已有部分折叠类扩展，但普遍偏碎片化：

| 已有插件类型 | 代表能力 | 局限性 | 我们的差异化定位 |
| --- | --- | --- | --- |
| 规则折叠类（如 Explicit Folding） | 自定义正则区域 | 配置门槛极高，需手写复杂正则，无默认按语义折叠与摘要 | **开箱即用**：内置 JetBrains 同款语义勾选体系 |
| 折叠美化类（如 Better Folding） | 折叠后显示行数或简单占位 | 缺乏多语言“打开即自动折叠”与 JSON 智能首 key 语义 | **折叠行为 + 折叠摘要一体化** |
| 行内折叠类（如 Inline Fold） | 隐藏单行 Tailwind/长属性 | 不处理结构化多行折叠，不支持 Java/Spring/K8s 等后端生态 | **对 Java/Spring + 全栈配置深度友好** |

---

## 9. 待团队评估与确认的问题（Open Questions）

请你和朋友在评审这份 v2 设计时，重点帮我们敲定以下 6 个问题，确认后即可直接拆解开发任务并开工：

1. **最核心的日常痛点是什么？**  
   你们目前觉得 VS Code 折叠最难受的前 2~3 个点分别是什么？（例如：打开 Java 文件不想看到满屏注释/注解/import？还是折叠 JSON/YAML 后看不清内容？还是缺少快捷键/区域折叠？）——这决定了 P0 的优先级权重。
2. **主力编程语言范围**  
   除了截图里提到的 Java / JS-TS / JSON / YAML / K8s / Markdown / XML / SQL，你们日常还会高频写 **Python、Go、Vue、Rust、C#** 等其他语言吗？需要同步纳入 P0/P1 吗？
3. **对“实验性行内折叠”的接受度**  
   对于单行内折叠（如 Markdown 链接、Data URI、HTML `style`、Java 泛型参数），因为需要用装饰器模拟并做“光标移入自动展开”，在多光标或快速选区时偶有轻微违和感。你们倾向于：
   - **方案 A**：P0 先聚焦 100% 稳健的“行级折叠 + 行尾摘要”，行内折叠放 P1/P2 并默认关闭；
   - **方案 B**：首版就把高频行内折叠（如 Data URI、Markdown 链接）一并做进默认体验。
4. **设置界面形态偏好**  
   希望 **P0 就直接做一个 1:1 参考 JetBrains 截图的 Webview 分组设置面板**，还是 **P0 先用 VS Code 原生 Settings 快速验证核心折叠体验、P1 再补 Webview 面板**？
5. **插件定位与命名**  
   计划仅内部自用，还是像 `endpoint-finder` 一样发布到 VS Code Marketplace？若公开发布，建议起一个更有辨识度的展示名与包名（例如 `JetFold` / `Smart Code Folding` / `FoldCraft`），避免与通用名称冲突。
6. **关于文档目录位置的小确认**  
   本仓库根目录 `README.md` 约定设计文档放在 `docs/<extension-name>/`，本次按你的指示将设计稿存放在 `extensions/code-folding/docs/plan/code-folding-design-v2.md`。后续定稿后，是否也希望同步维护一份精简版需求摘要到 `docs/code-folding/requirements.md` 以保持仓库统一？
