[English](https://github.com/zchdoc/vscode-extensions/blob/main/extensions/code-folding-jet/README.md) | [简体中文](https://github.com/zchdoc/vscode-extensions/blob/main/extensions/code-folding-jet/README.zh-cn.md)

# Code Folding Jet

JetBrains-style smart code folding for VS Code — built for developers who miss bottom-of-block folding, one-click fold/unfold all, default auto-folding, and meaningful folded summaries.

## Highlights

- **Bottom-of-Block Folding (Customizable Position, Content & Style)**:
  - Align directly **below** or **above** the closing delimiter (`}`).
  - Supports blocks down to **2 lines** (including empty blocks like `if () {\n}`).
  - Independently toggle **arrow icon**, **line count**, and **method name / header text** (default: arrow + line count).
  - Choose from built-in arrow icons, custom Unicode/Codicon text, or custom `<svg>` icon decorations.
  - Switch freely between `codelens` (single left-click), `inlayHint` (zero extra height), `both`, `hoverOnly`, and `off`.
- **JetBrains-Style Visual Settings Panel**:
  - Run **Code Folding Jet: Open Settings Panel** (`Ctrl+Shift+P`) to configure all switches, alignment, and custom SVG with live preview.
- **One-Click Editor Toolbar Actions**:
  - `Fold All`, `Unfold All`, `Fold Current Enclosing Block` (`Ctrl+Alt+[` / `Cmd+Alt+[`), and `Fold by Category...` right in the editor title bar.
- **Fold by Default (14+ Languages)**:
  - Covers Java, JS/TS, Vue, JSON, YAML, Markdown, XML/HTML, SQL, Python, Go, Rust, C, C#, and C++.
  - Supports File headers, Imports/Includes/Uses, Documentation comments, Multiline & consecutive single-line comments, Method bodies, and JetBrains `//<editor-fold desc="...">` + `#region`.
  - Cursor guard prevents auto-folding the block you jumped into (e.g. via Go to Definition).
- **Semantic Folded Summaries & Cursor-Aware Inline Folding**:
  - **JSON / JSONC**: Key/item count + `id`/`name`/`title` or first key preview.
  - **Java / Markdown / Kubernetes YAML**: One-line methods, getters/setters, annotations, JPA `@Query`, tables, code fences, `EnvVar`, and `ExecAction`.
  - **Inline Folding**: Base64 Data URIs, Markdown link URLs, and HTML/Vue `style` attributes that auto-expand as soon as your cursor enters the line.
