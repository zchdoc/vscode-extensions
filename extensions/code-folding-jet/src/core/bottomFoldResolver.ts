import { BottomFoldTarget, LineRange, truncateText } from "./types";

const CLOSING_LINE_REGEX = /^(\}|\]|\)|<\/[A-Za-z0-9_:-]+>|\*\/|-->|end\b|endif\b|endforeach\b)/;

export interface BottomFoldResolverInput {
  ranges: readonly LineRange[];
  lines: readonly string[];
  symbolNamesByStartLine?: ReadonlyMap<number, string>;
  minLines: number;
}

/**
 * Resolve long foldable blocks into bottom-of-block fold targets with:
 * - Accurate closingLine detection (accounting for language servers that set endLine = closingBrace - 1)
 * - Clean CodeLens line placement (uses blank line immediately below closingLine when available)
 * - Readable block label from LSP symbol names or header line fallback
 * - Deduplication when multiple blocks land on the same closing line
 */
export function resolveBottomFoldTargets(input: BottomFoldResolverInput): BottomFoldTarget[] {
  const { ranges, lines, symbolNamesByStartLine, minLines } = input;
  const effectiveMin = Math.max(3, minLines);
  const byClosingLine = new Map<number, BottomFoldTarget>();

  for (const range of ranges) {
    if (range.startLine < 0 || range.endLine <= range.startLine || range.startLine >= lines.length) {
      continue;
    }

    const clampedEnd = Math.min(range.endLine, lines.length - 1);
    const closingLine = detectClosingLine(range.startLine, clampedEnd, lines);
    const lineCount = closingLine - range.startLine + 1;

    if (lineCount < effectiveMin) {
      continue;
    }

    const symbolName = symbolNamesByStartLine?.get(range.startLine);
    const label = symbolName
      ? truncateText(symbolName, 36)
      : extractHeaderLabel(lines[range.startLine] ?? "");

    const codeLensLine =
      closingLine + 1 < lines.length && lines[closingLine + 1].trim() === ""
        ? closingLine + 1
        : closingLine;

    const candidate: BottomFoldTarget = {
      startLine: range.startLine,
      endLine: clampedEnd,
      closingLine,
      codeLensLine,
      lineCount,
      label,
    };

    const existing = byClosingLine.get(closingLine);
    if (!existing) {
      byClosingLine.set(closingLine, candidate);
      continue;
    }

    // Prefer symbol-named block or the larger enclosing block when two ranges share a closing line.
    const candidateHasSymbol = Boolean(symbolName);
    const existingHasSymbol = Boolean(symbolNamesByStartLine?.has(existing.startLine));
    if (
      (candidateHasSymbol && !existingHasSymbol) ||
      (candidateHasSymbol === existingHasSymbol && candidate.lineCount > existing.lineCount)
    ) {
      byClosingLine.set(closingLine, candidate);
    }
  }

  return Array.from(byClosingLine.values()).sort((a, b) => a.closingLine - b.closingLine);
}

/**
 * Find the innermost foldable range that encloses `cursorLine`.
 * Useful when the user presses "Fold Current Block" from near the bottom of a long method.
 */
export function findEnclosingRangeForLine(
  cursorLine: number,
  ranges: readonly LineRange[],
  lines: readonly string[],
): BottomFoldTarget | undefined {
  let best: BottomFoldTarget | undefined;

  for (const range of ranges) {
    if (range.startLine < 0 || range.endLine <= range.startLine || range.startLine >= lines.length) {
      continue;
    }
    const clampedEnd = Math.min(range.endLine, lines.length - 1);
    const closingLine = detectClosingLine(range.startLine, clampedEnd, lines);
    if (cursorLine >= range.startLine && cursorLine <= closingLine) {
      const lineCount = closingLine - range.startLine + 1;
      if (!best || lineCount < best.lineCount) {
        best = {
          startLine: range.startLine,
          endLine: clampedEnd,
          closingLine,
          codeLensLine: closingLine,
          lineCount,
          label: extractHeaderLabel(lines[range.startLine] ?? ""),
        };
      }
    }
  }
  return best;
}

function detectClosingLine(
  startLine: number,
  endLine: number,
  lines: readonly string[],
): number {
  const startIndent = leadingIndent(lines[startLine] ?? "");
  const currentLine = lines[endLine] ?? "";
  const currentTrimmed = currentLine.trim();
  const currentIndent = leadingIndent(currentLine);

  // If endLine is already a closing marker at the same indentation as startLine, keep it.
  if (CLOSING_LINE_REGEX.test(currentTrimmed) && currentIndent <= startIndent) {
    return endLine;
  }

  // Otherwise check endLine + 1 (language servers often return closingBraceLine - 1).
  const nextLineIndex = endLine + 1;
  if (nextLineIndex < lines.length) {
    const nextLine = lines[nextLineIndex];
    const nextTrimmed = nextLine.trim();
    const nextIndent = leadingIndent(nextLine);
    if (CLOSING_LINE_REGEX.test(nextTrimmed) && nextIndent <= startIndent) {
      return nextLineIndex;
    }
  }
  return endLine;
}

function leadingIndent(line: string): number {
  let n = 0;
  while (n < line.length && (line[n] === " " || line[n] === "\t")) {
    n += line[n] === "\t" ? 4 : 1;
  }
  return n;
}

export function extractHeaderLabel(rawLine: string): string {
  const trimmed = rawLine.trim();
  if (!trimmed) {
    return "block";
  }

  // Try matching common function/method/class declarations across languages.
  const fnMatch = trimmed.match(
    /(?:^|\s)(?:class|interface|enum|record|struct|trait|impl|def|func|fn|function)\s+([A-Za-z0-9_$.<>:]+)/,
  );
  if (fnMatch) {
    return truncateText(fnMatch[0].trim(), 34);
  }

  // Try Java/C#/C++/TS method signature: `public ResponseEntity<?> createOrder(`
  const methodMatch = trimmed.match(/([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/);
  if (methodMatch && !/^(if|for|while|switch|catch|return|new|assert|synchronized)$/.test(methodMatch[1])) {
    return truncateText(`${methodMatch[1]}()`, 34);
  }

  // Strip trailing `{` or `:` for readability.
  const cleaned = trimmed.replace(/\s*[\{:]+$/, "");
  return truncateText(cleaned || trimmed, 34);
}
