import { svgToDataUri } from "./svgUtils";
import {
  BottomFoldDisplayOptions,
  BottomFoldHoverOptions,
  BottomFoldPosition,
  BottomFoldTarget,
  LineRange,
  truncateText,
} from "./types";

const CLOSING_LINE_REGEX =
  /^(\}|\]|\)|<\/[A-Za-z0-9_:-]+>|\*\/|-->|#>|end\b|endif\b|endforeach\b|endlocal\b|goto\s+:?eof\b|exit\s+\/b\b|fi\b|done\b|esac\b)/i;

export interface BottomFoldResolverInput {
  ranges: readonly LineRange[];
  lines: readonly string[];
  symbolNamesByStartLine?: ReadonlyMap<number, string>;
  minLines: number;
  position?: BottomFoldPosition;
  tabSize?: number;
}

/**
 * Resolve foldable blocks into bottom-of-block fold targets with:
 * - Accurate closingLine detection (indentation-aware)
 * - Configurable CodeLens placement: `above` (directly above `}`) or `below` (directly below `}`)
 * - Horizontal indentation alignment with the closing delimiter `}`
 * - Support down to 2-line empty blocks (e.g. `if () {\n}`)
 */
export function resolveBottomFoldTargets(input: BottomFoldResolverInput): BottomFoldTarget[] {
  const {
    ranges,
    lines,
    symbolNamesByStartLine,
    minLines,
    position = "below",
    tabSize = 4,
  } = input;

  const effectiveMin = Math.max(2, minLines);
  const byClosingLine = new Map<number, BottomFoldTarget>();

  for (const range of ranges) {
    if (range.startLine < 0 || range.endLine <= range.startLine || range.startLine >= lines.length) {
      continue;
    }

    const clampedEnd = Math.min(range.endLine, lines.length - 1);
    const closingLine = detectClosingLine(range.startLine, clampedEnd, lines, tabSize);
    const lineCount = closingLine - range.startLine + 1;

    if (lineCount < effectiveMin) {
      continue;
    }

    const symbolName = symbolNamesByStartLine?.get(range.startLine);
    const label = symbolName
      ? truncateText(symbolName, 36)
      : extractHeaderLabel(lines[range.startLine] ?? "");

    const closingIndent = leadingIndent(lines[closingLine] ?? "", tabSize);
    let codeLensLine: number;
    let indentPadCount = 0;

    if (position === "above") {
      // VS Code renders a CodeLens on `closingLine` directly ABOVE `closingLine`,
      // natively aligned to `closingLine`'s first non-whitespace character (`}`).
      codeLensLine = closingLine;
      indentPadCount = 0;
    } else {
      // `below`: place CodeLens on `closingLine + 1` so it appears directly BELOW `}`.
      // If `closingLine` is the very last line of the file with no trailing line, fall back to `closingLine`.
      if (closingLine + 1 < lines.length) {
        codeLensLine = closingLine + 1;
        const nextLine = lines[codeLensLine];
        const nextIndent = nextLine.trim() === "" ? 0 : leadingIndent(nextLine, tabSize);
        indentPadCount = Math.max(0, closingIndent - nextIndent);
      } else {
        codeLensLine = closingLine;
        indentPadCount = 0;
      }
    }

    const candidate: BottomFoldTarget = {
      startLine: range.startLine,
      endLine: clampedEnd,
      closingLine,
      codeLensLine,
      indentPadCount,
      lineCount,
      label,
    };

    const existing = byClosingLine.get(closingLine);
    if (!existing) {
      byClosingLine.set(closingLine, candidate);
      continue;
    }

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
 * Format the bottom-fold label for CodeLens or InlayHint based on the 3 customizable display toggles.
 */
export function formatBottomFoldText(
  target: BottomFoldTarget,
  options: BottomFoldDisplayOptions,
  surface: "codelens" | "inlayHint",
): string {
  const arrow = resolveArrowGlyph(options.arrowIcon, options.customArrowText, surface);
  const parts: string[] = [];

  if (options.showArrow && arrow) {
    parts.push(arrow);
  }
  if (options.showLabel && target.label) {
    parts.push(target.label);
  }
  if (options.showLineCount) {
    if (surface === "inlayHint") {
      parts.push(options.showLabel ? `(${target.lineCount}L)` : `${target.lineCount}L`);
    } else {
      parts.push(
        options.showLabel
          ? `(${target.lineCount} lines)`
          : `${target.lineCount} ${target.lineCount === 1 ? "line" : "lines"}`,
      );
    }
  }

  // Fallback if all 3 checkboxes were unchecked so the clickable trigger remains visible
  const body = parts.length > 0 ? parts.join(" ") : arrow || "⌃";

  // Prefix with ZWSP (\u200B) so VS Code's CodeLens title `.trim()` does not strip leading padding,
  // and use Figure Space (\u2007) whose width closely matches a monospace editor column.
  if (surface === "codelens" && target.indentPadCount > 0) {
    return `\u200B${"\u2007".repeat(target.indentPadCount)}${body}`;
  }
  return body;
}

/**
 * Format the clickable Markdown link inner content for Hover bottom-fold popups.
 * Supports arrow presets, custom Unicode/Codicon text, inline custom SVG (`data:image/svg+xml;base64,...`),
 * and any combination of icon, `Fold` action text, label, line range, and line count.
 */
export function formatBottomFoldHoverContent(
  target: BottomFoldTarget,
  displayOptions: Pick<BottomFoldDisplayOptions, "arrowIcon" | "customArrowText">,
  hoverOptions: BottomFoldHoverOptions,
  customSvg: string,
): string {
  const svgUri = hoverOptions.useCustomSvg ? svgToDataUri(customSvg) : undefined;
  const arrowGlyph = escapeMarkdownLinkLabel(
    resolveArrowGlyph(displayOptions.arrowIcon, displayOptions.customArrowText, "hover"),
  );
  const iconToken = svgUri ? `![fold](${svgUri})` : arrowGlyph;

  const parts: string[] = [];
  if (hoverOptions.showIcon && iconToken) {
    parts.push(iconToken);
  }
  if (hoverOptions.showActionText) {
    parts.push("Fold");
  }
  const hasLabel = hoverOptions.showLabel && Boolean(target.label);
  if (hasLabel) {
    parts.push(`\`${escapeMarkdownInlineCode(target.label)}\``);
  }

  const metaParts: string[] = [];
  if (hoverOptions.showLineRange) {
    metaParts.push(`lines ${target.startLine + 1}–${target.closingLine + 1}`);
  }
  if (hoverOptions.showLineCount) {
    metaParts.push(`${target.lineCount} ${target.lineCount === 1 ? "line" : "lines"}`);
  }

  if (metaParts.length > 0) {
    const joinedMeta = metaParts.join(", ");
    if (hoverOptions.showActionText || hasLabel) {
      parts.push(`(${joinedMeta})`);
    } else {
      parts.push(joinedMeta);
    }
  }

  return parts.length > 0 ? parts.join(" ") : iconToken || "$(fold-up)";
}

function escapeMarkdownLinkLabel(value: string): string {
  return value.replace(/[\\[\]]/g, "\\$&");
}

function escapeMarkdownInlineCode(value: string): string {
  return value.replace(/[`\\[\]]/g, "\\$&");
}

const CODICON_TO_UNICODE: Record<string, string> = {
  "$(fold-up)": "⌃",
  "$(chevron-up)": "︿",
  "$(triangle-up)": "▲",
  "$(arrow-up)": "↑",
  "$(arrow-small-up)": "▴",
  "$(collapse-all)": "⏶",
};

export function resolveArrowGlyph(
  arrowIcon: string,
  customArrowText: string,
  surface: "codelens" | "inlayHint" | "hover",
): string {
  const chosen = arrowIcon === "custom" ? customArrowText.trim() || "⌃" : arrowIcon.trim() || "$(fold-up)";
  if (surface === "inlayHint") {
    // InlayHint labels do not parse $(codicon) syntax; map known codicons to clean Unicode arrows.
    if (chosen in CODICON_TO_UNICODE) {
      return CODICON_TO_UNICODE[chosen];
    }
    if (chosen.startsWith("$(") && chosen.endsWith(")")) {
      return "⌃";
    }
  }
  return chosen;
}

/**
 * Find the innermost foldable range that encloses `cursorLine`.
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
    const closingLine = detectClosingLine(range.startLine, clampedEnd, lines, 4);
    if (cursorLine >= range.startLine && cursorLine <= closingLine) {
      const lineCount = closingLine - range.startLine + 1;
      if (!best || lineCount < best.lineCount) {
        best = {
          startLine: range.startLine,
          endLine: clampedEnd,
          closingLine,
          codeLensLine: closingLine,
          indentPadCount: 0,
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
  tabSize: number,
): number {
  const startIndent = leadingIndent(lines[startLine] ?? "", tabSize);
  const currentLine = lines[endLine] ?? "";
  const currentTrimmed = currentLine.trim();
  const currentIndent = leadingIndent(currentLine, tabSize);

  // If endLine is already a closing marker at the same indentation as startLine, keep it.
  if (CLOSING_LINE_REGEX.test(currentTrimmed) && currentIndent <= startIndent) {
    return endLine;
  }

  // Otherwise check endLine + 1 (language servers often return closingBraceLine - 1).
  const nextLineIndex = endLine + 1;
  if (nextLineIndex < lines.length) {
    const nextLine = lines[nextLineIndex];
    const nextTrimmed = nextLine.trim();
    const nextIndent = leadingIndent(nextLine, tabSize);
    if (CLOSING_LINE_REGEX.test(nextTrimmed) && nextIndent <= startIndent) {
      return nextLineIndex;
    }
  }
  return endLine;
}

export function leadingIndent(line: string, tabSize = 4): number {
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

export function extractHeaderLabel(rawLine: string): string {
  const trimmed = rawLine.trim();
  if (!trimmed) {
    return "block";
  }

  // Batch / CMD subroutine label `:my_func`
  const batLabelMatch = trimmed.match(/^(:[A-Za-z_][A-Za-z0-9_.-]*)\b/);
  if (batLabelMatch && !trimmed.startsWith("::")) {
    return truncateText(batLabelMatch[1], 34);
  }

  // Declarations across Java/TS/Python/Go/Rust/PowerShell (supports hyphens & scope prefixes like `global:Add-ZchStartupMark`)
  const fnMatch = trimmed.match(
    /(?:^|\s)(?:class|interface|enum|record|struct|trait|impl|def|func|fn|function|filter|workflow)\s+([A-Za-z0-9_$:<>.-]+)/i,
  );
  if (fnMatch) {
    return truncateText(fnMatch[0].trim(), 34);
  }

  const methodMatch = trimmed.match(/([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/);
  if (methodMatch && !/^(if|for|while|switch|catch|return|new|assert|synchronized|param)$/i.test(methodMatch[1])) {
    return truncateText(`${methodMatch[1]}()`, 34);
  }

  const cleaned = trimmed.replace(/\s*[\{:(]+$/, "");
  return truncateText(cleaned || trimmed, 34);
}
