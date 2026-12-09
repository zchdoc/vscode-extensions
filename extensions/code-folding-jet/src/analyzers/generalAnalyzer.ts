import { DetectedRange, truncateText } from "../core/types";
import { DynamicLanguageSyntax } from "./languageFamily";
import { getLanguageSyntax, LanguageCommentSyntax } from "./languageSyntax";

interface RegionOpen {
  line: number;
  label: string;
}

const EDITOR_FOLD_OPEN = /(?:\/\/|#|<!--|--|\/\*|<#|::|\brem\b)\s*<editor-fold\b([^>]*)>/i;
const EDITOR_FOLD_CLOSE = /(?:\/\/|#|<!--|--|\/\*|<#|::|\brem\b)\s*<\/editor-fold>/i;
const REGION_OPEN = /^(?:\/\/|#|<!--|--|\/\*|<#|::|rem\b)\s*#?region\b(.*)$/i;
const REGION_CLOSE = /^(?:\/\/|#|<!--|--|\/\*|<#|::|rem\b)\s*#?endregion\b/i;

/**
 * Cross-language analyzer supporting all 14+ user languages:
 * - Custom regions (<editor-fold desc="...">, #region / region)
 * - File header comment block (top of file before first code statement)
 * - Documentation comments (/** ... * /, /// sequences, Python docstrings)
 * - Multiline block comments (/* ... * /, <!-- ... -->)
 * - Consecutive single-line comments (//, #, --)
 * - Import / Include / Use / Using blocks (including Go `import ( ... )`)
 */
export function analyzeGeneral(
  lines: readonly string[],
  languageId: string,
  dynamicSyntax?: DynamicLanguageSyntax,
): DetectedRange[] {
  const syntax = getLanguageSyntax(languageId, dynamicSyntax);
  const ranges: DetectedRange[] = [];

  detectCustomRegions(lines, syntax, ranges);
  detectCommentsAndFileHeader(lines, syntax, ranges);
  detectImports(lines, syntax, ranges);

  return ranges;
}

function detectCustomRegions(
  lines: readonly string[],
  syntax: LanguageCommentSyntax,
  out: DetectedRange[],
): void {
  const stack: RegionOpen[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (!trimmed) {
      continue;
    }

    const editorFoldMatch = trimmed.match(EDITOR_FOLD_OPEN);
    if (editorFoldMatch) {
      const attrs = editorFoldMatch[1] ?? "";
      const descMatch = attrs.match(/desc\s*=\s*["']([^"']+)["']/i);
      stack.push({ line: i, label: descMatch ? descMatch[1].trim() : "region" });
      continue;
    }

    if (EDITOR_FOLD_CLOSE.test(trimmed)) {
      const open = stack.pop();
      if (open && i > open.line) {
        out.push({
          startLine: open.line,
          endLine: i,
          category: "customRegion",
          provideRange: true,
          kind: "region",
          label: open.label,
          summary: open.label !== "region" ? truncateText(open.label, 48) : undefined,
        });
      }
      continue;
    }

    const regionOpenMatch = trimmed.match(REGION_OPEN);
    if (regionOpenMatch) {
      const rawLabel = (regionOpenMatch[1] ?? "")
        .replace(/-->\s*$/, "")
        .replace(/\*\/\s*$/, "")
        .replace(/#>\s*$/, "")
        .trim();
      stack.push({ line: i, label: rawLabel || "region" });
      continue;
    }

    if (REGION_CLOSE.test(trimmed)) {
      const open = stack.pop();
      if (open && i > open.line) {
        out.push({
          startLine: open.line,
          endLine: i,
          category: "customRegion",
          provideRange: true,
          kind: "region",
          label: open.label,
          summary: open.label !== "region" ? truncateText(open.label, 48) : undefined,
        });
      }
      continue;
    }

    // Also support extension-defined `folding.markers` from VS Code language-configuration.json
    if (syntax.customMarkerStart && syntax.customMarkerEnd) {
      if (syntax.customMarkerStart.test(lines[i])) {
        stack.push({ line: i, label: trimmed });
        continue;
      }
      if (syntax.customMarkerEnd.test(lines[i])) {
        const open = stack.pop();
        if (open && i > open.line) {
          out.push({
            startLine: open.line,
            endLine: i,
            category: "customRegion",
            provideRange: true,
            kind: "region",
            label: open.label,
          });
        }
      }
    }
  }
}

function detectCommentsAndFileHeader(
  lines: readonly string[],
  syntax: LanguageCommentSyntax,
  out: DetectedRange[],
): void {
  let seenNonHeaderCode = false;
  let foundFileHeader = false;

  let i = 0;
  while (i < lines.length) {
    const trimmed = lines[i].trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Allow shebang, XML prolog, or Batch @echo off above file header without marking code started.
    if (
      !seenNonHeaderCode &&
      (trimmed.startsWith("#!") ||
        trimmed.startsWith("<?xml") ||
        /^@?echo\s+(?:off|on)\b/i.test(trimmed))
    ) {
      i += 1;
      continue;
    }

    // Skip custom region directives so they aren't double-counted as comment sequences.
    if (
      EDITOR_FOLD_OPEN.test(trimmed) ||
      EDITOR_FOLD_CLOSE.test(trimmed) ||
      REGION_OPEN.test(trimmed) ||
      REGION_CLOSE.test(trimmed)
    ) {
      i += 1;
      continue;
    }

    // 1. HTML / XML block comments <!-- ... -->
    if (syntax.htmlComments && trimmed.startsWith("<!--")) {
      const start = i;
      let end = i;
      if (!trimmed.includes("-->")) {
        end = findClosingLine(lines, i + 1, "-->");
      }
      if (end > start) {
        const isHeader = !seenNonHeaderCode && !foundFileHeader;
        if (isHeader) {
          foundFileHeader = true;
        }
        out.push({
          startLine: start,
          endLine: end,
          category: isHeader ? "fileHeader" : "multilineComment",
          provideRange: true,
          kind: "comment",
        });
      }
      i = end + 1;
      continue;
    }

    // 2. Block comments (/* ... */, <# ... #>) and doc comments (/** ... */, PowerShell comment help)
    if (syntax.blockStart && syntax.blockEnd && trimmed.startsWith(syntax.blockStart)) {
      let isDoc =
        Boolean(syntax.docBlockStart) &&
        trimmed.startsWith(syntax.docBlockStart!) &&
        !trimmed.startsWith("/***");
      const start = i;
      let end = i;
      const closeAfterStart = trimmed.indexOf(syntax.blockEnd, syntax.blockStart.length);
      if (closeAfterStart === -1) {
        end = findClosingLine(lines, i + 1, syntax.blockEnd);
      }
      if (!isDoc && syntax.powershellHelpComments && end >= start) {
        for (let k = start; k <= end; k += 1) {
          if (/^\s*\.(?:SYNOPSIS|DESCRIPTION|PARAMETER|EXAMPLE|INPUTS|OUTPUTS|NOTES|LINK)\b/i.test(lines[k])) {
            isDoc = true;
            break;
          }
        }
      }
      if (end > start) {
        const isHeader = !seenNonHeaderCode && !foundFileHeader;
        if (isHeader) {
          foundFileHeader = true;
        }
        out.push({
          startLine: start,
          endLine: end,
          category: isHeader ? "fileHeader" : isDoc ? "docComment" : "multilineComment",
          provideRange: true,
          kind: "comment",
        });
      }
      i = end + 1;
      continue;
    }

    // 3. Python triple-quoted docstrings """...""" or '''...'''
    if (
      syntax.pythonDocstrings &&
      (trimmed.startsWith('"""') || trimmed.startsWith("'''"))
    ) {
      const quote = trimmed.slice(0, 3);
      const start = i;
      let end = i;
      if (trimmed.indexOf(quote, 3) === -1) {
        end = findClosingLine(lines, i + 1, quote);
      }
      if (end > start) {
        const isHeader = !seenNonHeaderCode && !foundFileHeader;
        if (isHeader) {
          foundFileHeader = true;
        }
        out.push({
          startLine: start,
          endLine: end,
          category: isHeader ? "fileHeader" : "docComment",
          provideRange: true,
          kind: "comment",
        });
      }
      i = end + 1;
      continue;
    }

    // 4. Doc single-line comments (/// in Rust / C# / C++)
    if (syntax.docLineComment && trimmed.startsWith(syntax.docLineComment)) {
      const start = i;
      let end = i;
      while (end + 1 < lines.length && lines[end + 1].trim().startsWith(syntax.docLineComment)) {
        end += 1;
      }
      if (end > start) {
        out.push({
          startLine: start,
          endLine: end,
          category: "docComment",
          provideRange: true,
          kind: "comment",
        });
      }
      i = end + 1;
      continue;
    }

    // 5. Consecutive single-line comments (//, #, --, ::, REM)
    const isSingleComment = (text: string): boolean =>
      Boolean(
        (syntax.lineComment && text.startsWith(syntax.lineComment)) ||
          (syntax.lineCommentRegex && syntax.lineCommentRegex.test(text)),
      );

    if (isSingleComment(trimmed)) {
      const start = i;
      let end = i;
      while (end + 1 < lines.length) {
        const nextTrimmed = lines[end + 1].trim();
        if (
          !isSingleComment(nextTrimmed) ||
          (syntax.docLineComment && nextTrimmed.startsWith(syntax.docLineComment)) ||
          EDITOR_FOLD_OPEN.test(nextTrimmed) ||
          EDITOR_FOLD_CLOSE.test(nextTrimmed) ||
          REGION_OPEN.test(nextTrimmed) ||
          REGION_CLOSE.test(nextTrimmed)
        ) {
          break;
        }
        end += 1;
      }
      if (end > start) {
        const isHeader = !seenNonHeaderCode && !foundFileHeader;
        if (isHeader) {
          foundFileHeader = true;
        }
        out.push({
          startLine: start,
          endLine: end,
          category: isHeader ? "fileHeader" : "lineCommentSequence",
          provideRange: true,
          kind: "comment",
        });
      }
      i = end + 1;
      continue;
    }

    // Any other non-empty line counts as real code.
    seenNonHeaderCode = true;
    i += 1;
  }
}

function detectImports(
  lines: readonly string[],
  syntax: LanguageCommentSyntax,
  out: DetectedRange[],
): void {
  // Handle Go multi-line `import ( ... )` blocks
  if (syntax.goImportBlock) {
    for (let i = 0; i < lines.length; i += 1) {
      if (/^import\s*\(\s*$/.test(lines[i].trim())) {
        const end = findClosingLine(lines, i + 1, ")");
        if (end > i) {
          out.push({
            startLine: i,
            endLine: end,
            category: "imports",
            provideRange: true,
            kind: "imports",
          });
        }
        i = end;
      }
    }
  }

  if (!syntax.importRegex) {
    return;
  }

  let i = 0;
  while (i < lines.length) {
    const trimmed = lines[i].trim();
    if (!syntax.importRegex.test(trimmed)) {
      i += 1;
      continue;
    }

    const start = i;
    let lastImportLine = i;
    let j = i;

    while (j < lines.length) {
      const cur = lines[j].trim();
      if (syntax.importRegex.test(cur)) {
        // Support multi-line JS/TS `import {\n  a,\n  b\n} from 'x';`
        let statementEnd = j;
        if (cur.includes("{") && !cur.includes("}")) {
          statementEnd = findClosingLine(lines, j + 1, "}");
        }
        lastImportLine = statementEnd;
        j = statementEnd + 1;
        continue;
      }
      if (cur === "") {
        // Look ahead past blank lines to see if imports continue in grouped blocks
        let k = j + 1;
        while (k < lines.length && lines[k].trim() === "") {
          k += 1;
        }
        if (k < lines.length && syntax.importRegex.test(lines[k].trim())) {
          j = k;
          continue;
        }
      }
      break;
    }

    if (lastImportLine > start) {
      out.push({
        startLine: start,
        endLine: lastImportLine,
        category: "imports",
        provideRange: true,
        kind: "imports",
      });
    }

    i = lastImportLine + 1;
  }
}

function findClosingLine(lines: readonly string[], fromLine: number, marker: string): number {
  for (let i = fromLine; i < lines.length; i += 1) {
    if (lines[i].includes(marker)) {
      return i;
    }
  }
  return fromLine - 1;
}
