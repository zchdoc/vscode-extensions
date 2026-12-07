# JetFold

JetBrains-style smart code folding for VS Code — built for developers who miss bottom-of-block folding, one-click fold/unfold all, default auto-folding, and meaningful folded summaries.

## Highlights

- **Bottom-of-Block Folding (4 Modes, User Configurable)**:
  - `codelens` *(default)*: Single-click `⌃ Fold <name> (N lines)` button near the closing line of long blocks (≥ 15 lines).
  - `inlayHint`: Inline trailing badge right after `}` with zero extra line height (`Ctrl/Cmd + Click` or hover-click).
  - `both`: Enable both CodeLens and InlayHint.
  - `hoverOnly`: Zero visual footprint; hover any closing line to click-fold.
  - Smoothly scrolls the folded header into view after folding.
- **One-Click Editor Toolbar Actions**:
  - `Fold All`, `Unfold All`, `Fold Current Enclosing Block` (`Ctrl+Alt+[` / `Cmd+Alt+[`), and `Fold by Category...` right in the editor title bar.
- **Fold by Default (14+ Languages)**:
  - Works across Java, JS/TS, Vue, JSON, YAML, Markdown, XML/HTML, SQL, Python, Go, Rust, C, C#, and C++.
  - Supports File headers, Imports/Includes/Uses, Documentation comments, Multiline & consecutive single-line comments, Method bodies, and JetBrains `//<editor-fold desc="...">` + `#region`.
  - Cursor guard prevents auto-folding the block you jumped into (e.g. via Go to Definition).
- **Semantic Folded Summaries**:
  - **JSON / JSONC**: Key/item count + `id`/`name`/`title` or first key preview.
  - **Java**: One-line methods, simple getters/setters, stacked annotations, inner & anonymous classes, multi-line JPA `@Query`.
  - **Markdown**: Front matter, tables (row count), code fences, and TOC.
  - **YAML / Kubernetes**: `EnvVar` and `ExecAction` summaries with configurable length limit.
- **Cursor-Aware Inline Folding**:
  - Folds long base64 Data URIs (and optionally Markdown link URLs / HTML `style` attributes), automatically expanding the moment your cursor enters the line.
