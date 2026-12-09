import { DetectedRange } from "../core/types";
import { DynamicLanguageSyntax, resolveCanonicalLanguageId } from "./languageFamily";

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
  "powershell",
  "shellscript",
]);

/**
 * Lightweight single-pass `{ ... }` block scanner for C-like, PowerShell, and Shell languages.
 * Properly handles language-specific comments and string/here-string escaping rules.
 * Emits `provideRange: true` for 2-line empty blocks (e.g. `if () {\n}`) that
 * language servers typically omit, ensuring they are genuinely foldable in VS Code.
 */
export function analyzeBraceBlocks(
  source: string,
  languageId: string,
  dynamicSyntax?: DynamicLanguageSyntax,
): DetectedRange[] {
  const lang = resolveCanonicalLanguageId(languageId);
  const isKnownBraceLang = BRACE_LANGUAGES.has(lang);
  const isDynamicBraceLang = !isKnownBraceLang && Boolean(dynamicSyntax?.hasBraces);
  if (!isKnownBraceLang && !isDynamicBraceLang) {
    return [];
  }

  if (lang === "powershell") {
    return analyzePowerShellBlocks(source);
  }

  const lineCommentToken = isDynamicBraceLang
    ? dynamicSyntax?.lineComment
    : lang === "shellscript"
      ? "#"
      : "//";
  const blockCommentPair: [string, string] | undefined = isDynamicBraceLang
    ? dynamicSyntax?.blockComment
    : lang === "shellscript"
      ? undefined
      : ["/*", "*/"];
  const isHashCommentLang = lang === "shellscript";
  const ranges: DetectedRange[] = [];
  const stack: number[] = [];
  let i = 0;
  let line = 0;
  const len = source.length;

  const peek = (offset = 0): string => source[i + offset] ?? "";
  const startsWithAt = (token: string): boolean => source.startsWith(token, i);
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

    if (lineCommentToken && startsWithAt(lineCommentToken)) {
      while (i < len && peek() !== "\n") {
        advance();
      }
      continue;
    }

    if (blockCommentPair && startsWithAt(blockCommentPair[0])) {
      for (let k = 0; k < blockCommentPair[0].length; k += 1) {
        advance();
      }
      const closeTok = blockCommentPair[1];
      while (i < len) {
        if (startsWithAt(closeTok)) {
          for (let k = 0; k < closeTok.length; k += 1) {
            advance();
          }
          break;
        }
        advance();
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
      const allowMultiline = isHashCommentLang;
      while (i < len) {
        const c = advance();
        if (c === "\\" && !(isHashCommentLang && quote === "'")) {
          if (i < len) {
            advance();
          }
          continue;
        }
        if (c === quote || (!allowMultiline && c === "\n")) {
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
          provideRange: isHashCommentLang || isDynamicBraceLang || endLine === startLine + 1,
        });
      }
      continue;
    }

    advance();
  }

  return ranges;
}

/**
 * Dedicated PowerShell `{ ... }` and `( ... )` block scanner:
 * - Respects `#` line comments and `<# ... #>` block comments (never confuses `/path/*` with C comments)
 * - Respects PowerShell string rules: `'C:\dir\'` (no backslash escape; `''` escapes `'`),
 *   `"..."` (backtick `` ` `` escapes, NOT `\`), and `@" ... "@` / `@' ... '@` here-strings
 * - Marks `provideRange: true` so functions, `param(...)`, hashtables `@{...}`, and blocks
 *   remain 100% foldable even without `ms-vscode.powershell` LSP installed.
 */
function analyzePowerShellBlocks(source: string): DetectedRange[] {
  const ranges: DetectedRange[] = [];
  const braceStack: number[] = [];
  const parenStack: number[] = [];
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

    // PowerShell block comment <# ... #>
    if (ch === "<" && peek(1) === "#") {
      advance();
      advance();
      while (i < len) {
        if (peek() === "#" && peek(1) === ">") {
          advance();
          advance();
          break;
        }
        advance();
      }
      continue;
    }

    // PowerShell single-line comment #
    if (ch === "#") {
      while (i < len && peek() !== "\n") {
        advance();
      }
      continue;
    }

    // PowerShell here-strings: @" \r?\n ... \n"@ or @' \r?\n ... \n'@
    if (
      ch === "@" &&
      (peek(1) === '"' || peek(1) === "'") &&
      (peek(2) === "\n" || (peek(2) === "\r" && peek(3) === "\n"))
    ) {
      const quote = peek(1);
      advance();
      advance();
      let atLineStart = false;
      while (i < len) {
        const c = advance();
        if (c === "\n") {
          atLineStart = true;
          continue;
        }
        if (atLineStart && c === quote && peek() === "@") {
          advance();
          break;
        }
        if (c !== "\r") {
          atLineStart = false;
        }
      }
      continue;
    }

    // PowerShell single-quoted literal '...' (no backslash or backtick escaping; '' escapes ')
    if (ch === "'") {
      advance();
      while (i < len) {
        const c = advance();
        if (c === "'") {
          if (peek() === "'") {
            advance();
            continue;
          }
          break;
        }
      }
      continue;
    }

    // PowerShell double-quoted literal "..." (backtick ` escapes next char, NOT \)
    if (ch === '"') {
      advance();
      while (i < len) {
        const c = advance();
        if (c === "`") {
          if (i < len) {
            advance();
          }
          continue;
        }
        if (c === '"' && peek() === '"') {
          advance();
          continue;
        }
        if (c === '"') {
          break;
        }
      }
      continue;
    }

    // Backtick escape outside strings (e.g. line continuation or literal char)
    if (ch === "`") {
      advance();
      if (i < len) {
        advance();
      }
      continue;
    }

    if (ch === "{") {
      braceStack.push(line);
      advance();
      continue;
    }

    if (ch === "}") {
      const startLine = braceStack.pop();
      const endLine = line;
      advance();
      if (startLine !== undefined && endLine > startLine) {
        ranges.push({
          startLine,
          endLine,
          category: "braceBlock",
          provideRange: true,
        });
      }
      continue;
    }

    if (ch === "(") {
      parenStack.push(line);
      advance();
      continue;
    }

    if (ch === ")") {
      const startLine = parenStack.pop();
      const endLine = line;
      advance();
      if (startLine !== undefined && endLine > startLine) {
        ranges.push({
          startLine,
          endLine,
          category: "braceBlock",
          provideRange: true,
        });
      }
      continue;
    }

    advance();
  }

  return ranges;
}
