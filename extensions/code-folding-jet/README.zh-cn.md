[English](https://github.com/zchdoc/vscode-extensions/blob/main/extensions/code-folding-jet/README.md) | [简体中文](https://github.com/zchdoc/vscode-extensions/blob/main/extensions/code-folding-jet/README.zh-cn.md)

# Code Folding Jet

面向 VS Code 的类 JetBrains 智能代码折叠扩展，重点解决代码块无法从底部折叠、缺少一键全折/全展按钮、打开文件无法按类型默认折叠、以及折叠后缺乏语义摘要等痛点。

## 核心特性

- **代码块底部折叠（支持位置、内容与样式全自定义）**：
  - 支持与结束符号（如 `}`）水平对齐，可自由选择显示在 **正下方** 或 **正上方**。
  - 最小折叠行数默认 **2 行**，支持折叠类似 `if () {\n}` 的空代码块。
  - **显示内容全自由组合**：CodeLens / InlayHint 支持独立勾选折叠箭头、行数、方法名/首行内容；**Hover 悬停模式**同样支持自由组合（可仅显示箭头或单个自定义 SVG 折叠图标、箭头/SVG + 行数、方法名、`Fold` 文字、起止行号等任意组合）。
  - 支持选择内置箭头图标、自定义字符/Codicon，以及粘贴自定义 `<svg>` 代码（可作为代码行装饰，也可直接在 Hover 可点击折叠链接中渲染为 SVG 图标）。
  - 支持在 `codelens`（左键单点）、`inlayHint`（零额外行高）、`both`、`hoverOnly`、`off` 之间自由切换。
- **JetBrains 风格可视化设置面板**：
  - 按 `Ctrl+Shift+P` 执行 **Code Folding Jet: 打开设置面板**，一站式勾选全部规则、切换对齐位置并实时预览自定义 SVG。
- **编辑器右上角一键折叠工具栏与语言策略选择器**：
  - 直接提供 `全部折叠`、`全部展开`、`查看 / 选择折叠语言与策略…`（位于全部展开右侧的 `{}` 按钮，可开关）、`折叠当前所在代码块`（快捷键 `Ctrl+Alt+[` / `Cmd+Alt+[`）、`按类别折叠…`。
  - 默认自动读取 VS Code 右下角识别语言，内置 50+ 衍生语言家族映射（如 `dockercompose`→YAML、`snippets`→JSONC、`cuda-cpp`→C++、`mdx`→Markdown），并动态解析所有已安装扩展的 `language-configuration.json` 语法定义；遇到未识别的纯文本/特殊后缀文件也可一键手动指定当前文件折叠策略。
- **打开文件自动默认折叠（覆盖 16+ 语言，全部默认关闭、按需开启）**：
  - 所有打开文件自动折叠开关均**默认关闭**，完全由用户自主选择开启。
  - 支持 Java、JS/TS、Vue、JSON、YAML、Markdown、XML/HTML、SQL、Python、Go、Rust、C、C#、C++、PowerShell（`.ps1`）、Windows 批处理（`.cmd`/`.bat`）及 Shell 脚本。
  - 支持文件头注释、Imports/Include/Use、文档注释、多行与连续单行注释、方法体、以及 JetBrains `//<editor-fold desc="...">` 与 `#region`。
  - 内置单次折叠记忆（切 Tab 不重复打扰）与光标保护（转到定义时不折起目标方法）。
- **折叠后语义摘要与光标感知行内折叠**：
  - **JSON / JSONC**：显示 key/元素数量 + `id`/`name`/`title` 或首 key 预览。
  - **Java / Markdown / Kubernetes YAML**：单行方法与 Getter/Setter 预览、注解块、JPA `@Query`、表格、代码块、`EnvVar`、`ExecAction`。
  - **行内折叠**：超长 base64 Data URI、Markdown 长链接、HTML/Vue 超长 `style` 属性，光标移入该行瞬间自动展开。
