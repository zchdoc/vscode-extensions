[English](https://github.com/zchdoc/vscode-extensions/blob/main/extensions/code-folding-jet/README.md) | [简体中文](https://github.com/zchdoc/vscode-extensions/blob/main/extensions/code-folding-jet/README.zh-cn.md)

# Code Folding Jet

JetBrains-style smart code folding for VS Code — built for developers who miss bottom-of-block folding, one-click fold/unfold all, default auto-folding, and meaningful folded summaries.

## Highlights

- **Bottom-of-Block Folding (Customizable Position, Content & Style)**:
  - Align directly **below** or **above** the closing delimiter (`}`).
  - Supports blocks down to **2 lines** (including empty blocks like `if () {\n}`).
  - Independently toggle **arrow icon**, **line count**, and **method name / header text** for CodeLens/InlayHint, plus full **Hover popup customization** (icon-only, custom SVG fold icon, icon + line count, label, `Fold` text, or line range combinations).
  - Choose from built-in arrow icons, custom Unicode/Codicon text, or custom `<svg>` icons (rendered both as editor decorations and directly inside clickable Hover fold links).
  - Switch freely between `codelens` (single left-click), `inlayHint` (zero extra height), `both`, `hoverOnly`, and `off`.
- **JetBrains-Style Visual Settings Panel**:
  - Run **Code Folding Jet: Open Settings Panel** (`Ctrl+Shift+P`) to configure all switches, alignment, and custom SVG with live preview.
- **One-Click Editor Toolbar & Language Strategy Picker**:
  - `Fold All`, `Unfold All`, `Select Folding Language / Strategy...` (`{}` right next to Unfold All), `Fold Current Enclosing Block` (`Ctrl+Alt+[` / `Cmd+Alt+[`), and `Fold by Category...` right in the editor title bar.
  - Automatically reads VS Code's detected bottom-right language (`document.languageId`), maps language families (`dockercompose`→YAML, `snippets`→JSONC, `cuda-cpp`→C++, `mdx`→Markdown, etc.), and dynamically parses installed extensions' `language-configuration.json` syntax rules — while allowing one-click per-file strategy override for `plaintext` or custom files.
- **Fold by Default (16+ Languages, Opt-in by Default)**:
  - All auto-fold-on-open switches default to **off** so you are in full control of what collapses automatically.
  - Covers Java, JS/TS, Vue, JSON, YAML, Markdown, XML/HTML, SQL, Python, Go, Rust, C, C#, C++, PowerShell (`.ps1`), Windows Batch/CMD (`.cmd`/`.bat`), and Shell scripts.
  - Supports File headers, Imports/Includes/Uses, Documentation comments, Multiline & consecutive single-line comments, Method bodies, and JetBrains `//<editor-fold desc="...">` + `#region`.
  - Cursor guard prevents auto-folding the block you jumped into (e.g. via Go to Definition).
- **Semantic Folded Summaries & Cursor-Aware Inline Folding**:
  - **JSON / JSONC**: Key/item count + `id`/`name`/`title` or first key preview.
  - **Java / Markdown / Kubernetes YAML**: One-line methods, getters/setters, annotations, JPA `@Query`, tables, code fences, `EnvVar`, and `ExecAction`.
  - **Inline Folding**: Base64 Data URIs, Markdown link URLs, and HTML/Vue `style` attributes that auto-expand as soon as your cursor enters the line.
