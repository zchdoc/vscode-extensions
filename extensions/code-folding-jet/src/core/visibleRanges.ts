import { LineRange } from "./types";

/**
 * Given VS Code editor.visibleRanges sorted top-to-bottom, infer which start lines
 * are currently collapsed and how many lines are hidden directly beneath each.
 *
 * When lines (A+1 .. B-1) are hidden by a fold, visibleRanges contains a gap where
 * ranges[i].endLine === A and ranges[i+1].startLine === B (with B > A + 1).
 */
export function detectFoldedStartLines(visibleRanges: readonly LineRange[]): Map<number, number> {
  const folded = new Map<number, number>();
  if (visibleRanges.length < 2) {
    return folded;
  }

  const sorted = [...visibleRanges].sort((a, b) => a.startLine - b.startLine);
  for (let i = 0; i < sorted.length - 1; i += 1) {
    const current = sorted[i];
    const next = sorted[i + 1];
    const hiddenLines = next.startLine - current.endLine - 1;
    if (hiddenLines > 0) {
      folded.set(current.endLine, hiddenLines);
    }
  }
  return folded;
}

/**
 * Check if a specific line is currently hidden inside any folded gap.
 */
export function isLineHiddenInVisibleRanges(
  line: number,
  visibleRanges: readonly LineRange[],
): boolean {
  if (visibleRanges.length === 0) {
    return false;
  }
  const sorted = [...visibleRanges].sort((a, b) => a.startLine - b.startLine);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  if (line < first.startLine || line > last.endLine) {
    return false;
  }
  for (const r of sorted) {
    if (line >= r.startLine && line <= r.endLine) {
      return false;
    }
  }
  return true;
}

/**
 * Check if a glob-like exclude pattern matches a normalized file path.
 * Supports `*`, `**`, and `?` wildcards.
 */
export function matchesExcludePatterns(filePath: string, patterns: readonly string[]): boolean {
  if (patterns.length === 0) {
    return false;
  }
  const normalized = filePath.replace(/\\/g, "/");
  for (const raw of patterns) {
    const pattern = raw.trim();
    if (!pattern) {
      continue;
    }
    const regex = globToRegExp(pattern.replace(/\\/g, "/"));
    if (regex.test(normalized)) {
      return true;
    }
  }
  return false;
}

function globToRegExp(glob: string): RegExp {
  let out = "^";
  let i = 0;
  while (i < glob.length) {
    const ch = glob[i];
    if (ch === "*") {
      if (glob[i + 1] === "*") {
        if (glob[i + 2] === "/") {
          out += "(?:.*/)?";
          i += 3;
        } else {
          out += ".*";
          i += 2;
        }
      } else {
        out += "[^/]*";
        i += 1;
      }
    } else if (ch === "?") {
      out += "[^/]";
      i += 1;
    } else if ("\\^$.|+()[]{}".includes(ch)) {
      out += `\\${ch}`;
      i += 1;
    } else {
      out += ch;
      i += 1;
    }
  }
  out += "$";
  return new RegExp(out, "i");
}
