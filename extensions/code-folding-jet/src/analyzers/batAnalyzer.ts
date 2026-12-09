import { DetectedRange } from "../core/types";

const COMMENT_LINE_REGEX = /^(?:::|rem(?:\s|$))/i;
const LABEL_LINE_REGEX = /^\s*:([A-Za-z_][A-Za-z0-9_.-]*)(?:\s|$)/;
const UNCONDITIONAL_EXIT_REGEX = /^(?:goto\s+:?eof|exit\s+\/b)\b/i;

/**
 * Structural analyzer for Windows Batch / CMD scripts (`.cmd`, `.bat`):
 * - Multi-line parenthesized command blocks: `if ... ( ... )`, `) else ( ... )`, `for ... do ( ... )`
 * - Top-level subroutine labels: `:my_func` ... `exit /b` / `goto :eof` / before next `:label`
 */
export function analyzeBat(lines: readonly string[]): DetectedRange[] {
  const ranges: DetectedRange[] = [];
  if (lines.length === 0) {
    return ranges;
  }

  detectParenthesizedBlocks(lines, ranges);
  detectSubroutineLabels(lines, ranges);

  return ranges;
}

function isBatComment(trimmed: string): boolean {
  return COMMENT_LINE_REGEX.test(trimmed);
}

function parseLabelName(line: string): string | undefined {
  const trimmed = line.trim();
  if (!trimmed || isBatComment(trimmed)) {
    return undefined;
  }
  const match = line.match(LABEL_LINE_REGEX);
  if (!match) {
    return undefined;
  }
  const name = match[1];
  if (name.toLowerCase() === "eof") {
    return undefined;
  }
  return name;
}

/**
 * Net parenthesis delta on a single non-comment Batch line, ignoring `"..."` strings and `^` escapes.
 */
function scanBatParensOnLine(
  line: string,
  lineIndex: number,
  stack: number[],
  out: DetectedRange[],
): void {
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === "^" && !inQuotes) {
      i += 1;
      continue;
    }
    if (ch === '"') {
      inQuotes = !inQuotes;
      continue;
    }
    if (inQuotes) {
      continue;
    }
    if (ch === "(") {
      stack.push(lineIndex);
    } else if (ch === ")") {
      const startLine = stack.pop();
      if (startLine !== undefined && lineIndex > startLine) {
        out.push({
          startLine,
          endLine: lineIndex,
          category: "braceBlock",
          provideRange: true,
        });
      }
    }
  }
}

function detectParenthesizedBlocks(lines: readonly string[], out: DetectedRange[]): void {
  const stack: number[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (!trimmed || isBatComment(trimmed)) {
      continue;
    }
    scanBatParensOnLine(lines[i], i, stack, out);
  }
}

function detectSubroutineLabels(lines: readonly string[], out: DetectedRange[]): void {
  const labels: Array<{ line: number; name: string }> = [];
  for (let i = 0; i < lines.length; i += 1) {
    const name = parseLabelName(lines[i]);
    if (name) {
      labels.push({ line: i, name });
    }
  }

  for (let idx = 0; idx < labels.length; idx += 1) {
    const current = labels[idx];
    const limitExclusive = idx + 1 < labels.length ? labels[idx + 1].line : lines.length;

    // Exclude trailing blank lines and banner comments that belong to the NEXT subroutine header
    let effectiveLimit = limitExclusive - 1;
    while (effectiveLimit > current.line && lines[effectiveLimit].trim() === "") {
      effectiveLimit -= 1;
    }
    if (idx + 1 < labels.length) {
      let commentScan = effectiveLimit;
      while (commentScan > current.line && isBatComment(lines[commentScan].trim())) {
        commentScan -= 1;
      }
      if (commentScan < effectiveLimit && lines[commentScan].trim() === "") {
        effectiveLimit = commentScan;
        while (effectiveLimit > current.line && lines[effectiveLimit].trim() === "") {
          effectiveLimit -= 1;
        }
      }
    }

    let parenDepth = 0;
    let endLine = -1;

    for (let j = current.line + 1; j <= effectiveLimit; j += 1) {
      const trimmed = lines[j].trim();
      if (!trimmed) {
        continue;
      }
      if (isBatComment(trimmed)) {
        endLine = j;
        continue;
      }

      // Track paren depth so `if ... ( exit /b 1 )` early guards don't cut off the subroutine
      let inQuotes = false;
      for (let c = 0; c < lines[j].length; c += 1) {
        const ch = lines[j][c];
        if (ch === "^" && !inQuotes) {
          c += 1;
          continue;
        }
        if (ch === '"') {
          inQuotes = !inQuotes;
          continue;
        }
        if (!inQuotes) {
          if (ch === "(") {
            parenDepth += 1;
          } else if (ch === ")") {
            parenDepth = Math.max(0, parenDepth - 1);
          }
        }
      }

      endLine = j;

      if (parenDepth === 0 && UNCONDITIONAL_EXIT_REGEX.test(trimmed)) {
        break;
      }
    }

    if (endLine > current.line) {
      out.push({
        startLine: current.line,
        endLine,
        category: "methodBody",
        provideRange: true,
        label: `:${current.name}`,
      });
    }
  }
}
