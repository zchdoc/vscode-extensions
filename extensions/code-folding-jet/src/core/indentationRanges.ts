import { LineRange } from "./types";

/**
 * Compute VS Code-compatible indentation-based folding ranges.
 * Mirrors Monaco's IndentRangeProvider: for a block starting at `startLine` whose
 * closing delimiter sits at the same (or smaller) indent on line `i`, the range ends
 * at `i - 1` (last non-empty inner line) so the closing delimiter stays visible when folded.
 */
export function computeIndentationRanges(lines: readonly string[], tabSize = 4): LineRange[] {
  const ranges: LineRange[] = [];
  const stack: Array<{ line: number; indent: number }> = [];

  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (!trimmed) {
      continue;
    }
    const indent = getIndent(lines[i], tabSize);
    while (stack.length > 0 && indent <= stack[stack.length - 1].indent) {
      const popped = stack.pop()!;
      const endLine = findLastNonEmptyLine(lines, i - 1);
      if (endLine > popped.line) {
        ranges.push({ startLine: popped.line, endLine });
      }
    }
    stack.push({ line: i, indent });
  }

  const lastLine = findLastNonEmptyLine(lines, lines.length - 1);
  while (stack.length > 0) {
    const popped = stack.pop()!;
    if (lastLine > popped.line) {
      ranges.push({ startLine: popped.line, endLine: lastLine });
    }
  }

  return ranges;
}

function getIndent(line: string, tabSize: number): number {
  let n = 0;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === " ") {
      n += 1;
    } else if (ch === "\t") {
      n += tabSize;
    } else {
      break;
    }
  }
  return n;
}

function findLastNonEmptyLine(lines: readonly string[], from: number): number {
  for (let i = from; i >= 0; i -= 1) {
    if (lines[i].trim() !== "") {
      return i;
    }
  }
  return 0;
}
