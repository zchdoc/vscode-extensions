import { DetectedRange } from "../core/types";

const BRACE_LANGUAGES = new Set([
  "java",
  "javascript",
  "typescript",
  "javascriptreact",
  "typescriptreact",
  "vue",
  "go",
  "rust",
  "c",
  "cpp",
  "csharp",
  "kotlin",
  "swift",
  "php",
  "dart",
  "css",
  "scss",
  "less",
]);

/**
 * Lightweight single-pass `{ ... }` block scanner for C-like / brace languages.
 * Properly ignores comments and string/template literals.
 * Emits `provideRange: true` for 2-line empty blocks (e.g. `if () {\n}`) that
 * language servers typically omit, ensuring they are genuinely foldable in VS Code.
 */
export function analyzeBraceBlocks(source: string, languageId: string): DetectedRange[] {
  const lang = languageId.toLowerCase();
  if (!BRACE_LANGUAGES.has(lang)) {
    return [];
  }

  const ranges: DetectedRange[] = [];
  const stack: number[] = [];
  let i = 0;
  let line = 0;
  const len = source.length;

  const peek = (offset = 0): string => source[i + offset] ?? "";
  const advance = (): string => {
    const ch = source[i];
    i += 1;
    if (ch === "\n") {
      line += 1;
    }
    return ch;
  };

  while (i < len) {
    const ch = peek();

    // Line comment //
    if (ch === "/" && peek(1) === "/") {
      while (i < len && peek() !== "\n") {
        advance();
      }
      continue;
    }

    // Block comment /* ... */
    if (ch === "/" && peek(1) === "*") {
      advance();
      advance();
      while (i < len) {
        const c = advance();
        if (c === "*" && peek() === "/") {
          advance();
          break;
        }
      }
      continue;
    }

    // HTML comment <!-- ... --> (Vue templates)
    if (lang === "vue" && ch === "<" && peek(1) === "!" && peek(2) === "-" && peek(3) === "-") {
      advance();
      advance();
      advance();
      advance();
      while (i < len) {
        if (peek() === "-" && peek(1) === "-" && peek(2) === ">") {
          advance();
          advance();
          advance();
          break;
        }
        advance();
      }
      continue;
    }

    // Java / Kotlin triple-quoted text blocks """..."""
    if ((lang === "java" || lang === "kotlin") && ch === '"' && peek(1) === '"' && peek(2) === '"') {
      advance();
      advance();
      advance();
      while (i < len) {
        if (peek() === '"' && peek(1) === '"' && peek(2) === '"') {
          advance();
          advance();
          advance();
          break;
        }
        if (peek() === "\\") {
          advance();
          if (i < len) {
            advance();
          }
          continue;
        }
        advance();
      }
      continue;
    }

    // Double-quoted or single-quoted string/char literals
    if (ch === '"' || ch === "'") {
      // In Rust, single quote can be a lifetime like `'a`; skip char scan unless it looks like a char literal
      if (ch === "'" && lang === "rust") {
        const next = peek(1);
        const after = peek(2);
        if (next === "\\") {
          advance();
          advance();
          if (i < len) {
            advance();
          }
          if (peek() === "'") {
            advance();
          }
          continue;
        }
        if (after === "'") {
          advance();
          advance();
          advance();
          continue;
        }
        advance();
        continue;
      }

      const quote = advance();
      while (i < len) {
        const c = advance();
        if (c === "\\") {
          if (i < len) {
            advance();
          }
          continue;
        }
        if (c === quote || c === "\n") {
          break;
        }
      }
      continue;
    }

    // Backtick template/raw strings (JS/TS/Go/Vue)
    if (
      ch === "`" &&
      (lang === "javascript" ||
        lang === "typescript" ||
        lang === "javascriptreact" ||
        lang === "typescriptreact" ||
        lang === "vue" ||
        lang === "go")
    ) {
      advance();
      while (i < len) {
        const c = advance();
        if (c === "\\" && lang !== "go") {
          if (i < len) {
            advance();
          }
          continue;
        }
        if (c === "`") {
          break;
        }
      }
      continue;
    }

    if (ch === "{") {
      stack.push(line);
      advance();
      continue;
    }

    if (ch === "}") {
      const startLine = stack.pop();
      const endLine = line;
      advance();
      if (startLine !== undefined && endLine > startLine) {
        ranges.push({
          startLine,
          endLine,
          category: "braceBlock",
          // Emit FoldingRange for 2-line empty blocks (`if () {\n}`) that LSPs usually skip
          provideRange: endLine === startLine + 1,
        });
      }
      continue;
    }

    advance();
  }

  return ranges;
}
