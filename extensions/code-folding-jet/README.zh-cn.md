# JetFold

面向 VS Code 的类 JetBrains 智能代码折叠扩展，重点解决长代码块无法从底部折叠、缺少一键全折/全展按钮、打开文件无法按类型默认折叠、以及折叠后缺乏语义摘要等痛点。

## 核心特性

- **长代码块底部折叠（4 种交互模式，自由切换）**：
  - `codelens`（默认）：在超过阈值（默认 ≥ 15 行）的代码块闭合行附近显示单点按钮 `⌃ Fold <name> (N lines)`，**鼠标左键单点直接折叠**。
  - `inlayHint`：紧跟在闭合 `}` 右侧同行显示轻量胶囊标签，**零额外行高**（支持 `Ctrl/Cmd + 左键` 或悬停单点折叠）。
  - `both`：同时启用 CodeLens 与 InlayHint。
  - `hoverOnly`：零界面占位，鼠标悬停在闭合行时弹出可单点的折叠链接。
  - 折叠后自动将块头平滑定位到视口中。
- **编辑器右上角一键折叠工具栏**：
  - 直接提供 `全部折叠`、`全部展开`、`折叠当前所在代码块`（快捷键 `Ctrl+Alt+[` / `Cmd+Alt+[`）、`按类别折叠…` 单点按钮。
- **打开文件自动默认折叠（覆盖 14+ 主力语言）**：
  - 支持 Java、JS/TS、Vue、JSON、YAML、Markdown、XML/HTML、SQL、Python、Go、Rust、C、C#、C++。
  - 支持文件头注释、Imports/Include/Use、文档注释、多行与连续单行注释、方法体、以及 JetBrains `//<editor-fold desc="...">` 与 `#region`。
  - 内置单次折叠记忆（切 Tab 不重复打扰）与光标保护（转到定义时不折起目标方法）。
- **折叠后语义摘要增强**：
  - **JSON / JSONC**：显示 key/元素数量 + `id`/`name`/`title` 或首 key 预览。
  - **Java**：单行方法与简单 Getter/Setter 预览、连续/多行注解、内部类、匿名类、多行 JPA `@Query`。
  - **Markdown**：Front matter、表格（行数）、代码块与目录（TOC）。
  - **YAML / Kubernetes**：`EnvVar` 与 `ExecAction` 折叠及截断摘要。
- **光标感知行内折叠**：
  - 支持超长 base64 Data URI（以及可选的 Markdown 长链接、HTML/Vue 超长 `style` 属性），光标移入该行瞬间自动展开。
