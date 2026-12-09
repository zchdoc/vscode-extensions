import assert from "node:assert/strict";
import test from "node:test";
import { analyzeBraceBlocks } from "../src/analyzers/braceBlockAnalyzer";
import {
  findEnclosingRangeForLine,
  formatBottomFoldText,
  resolveBottomFoldTargets,
} from "../src/core/bottomFoldResolver";
import { normalizeCustomSvg } from "../src/core/svgUtils";
import { detectFoldedStartLines, matchesExcludePatterns } from "../src/core/visibleRanges";

test("detectFoldedStartLines extracts collapsed start lines and hidden counts from visibleRanges gaps", () => {
  const folded = detectFoldedStartLines([
    { startLine: 0, endLine: 5 },
    { startLine: 18, endLine: 25 },
    { startLine: 30, endLine: 45 },
  ]);

  assert.equal(folded.size, 2);
  assert.equal(folded.get(5), 12);
  assert.equal(folded.get(25), 4);
});

test("matchesExcludePatterns handles glob wildcards across OS separators", () => {
  const patterns = ["**/node_modules/**", "**/dist/**", "**/*.min.*"];
  assert.equal(matchesExcludePatterns("E:\\repo\\node_modules\\pkg\\index.js", patterns), true);
  assert.equal(matchesExcludePatterns("/repo/web/app.min.js", patterns), true);
  assert.equal(matchesExcludePatterns("/repo/src/orderService.java", patterns), false);
});

test("resolveBottomFoldTargets aligns closing brace, places CodeLens on trailing blank line, and resolves labels", () => {
  const lines = [
    "public class OrderService {",
    "  public void processOrder() {",
    ...Array.from({ length: 16 }, (_, idx) => `    step(${idx});`),
    "  }",
    "",
    "  public void shortMethod() {",
    "    return;",
    "  }",
    "}",
  ];

  // Simulate language server returning endLine = line before closing `}` (line 17 instead of 18)
  const ranges = [
    { startLine: 0, endLine: 22 },
    { startLine: 1, endLine: 17 },
    { startLine: 20, endLine: 21 },
  ];

  const symbolMap = new Map<number, string>([
    [0, "OrderService"],
    [1, "processOrder()"],
  ]);

  const targets = resolveBottomFoldTargets({
    ranges,
    lines,
    symbolNamesByStartLine: symbolMap,
    minLines: 15,
  });

  assert.equal(targets.length, 2);

  // Inner method `processOrder()`: lines 1..18 (18 lines), blank line at 19 -> codeLensLine = 19
  const methodTarget = targets.find((t) => t.startLine === 1);
  assert.ok(methodTarget);
  assert.equal(methodTarget.closingLine, 18);
  assert.equal(methodTarget.codeLensLine, 19);
  assert.equal(methodTarget.lineCount, 18);
  assert.equal(methodTarget.label, "processOrder()");

  // Outer class `OrderService`: closing brace at line 23
  const classTarget = targets.find((t) => t.startLine === 0);
  assert.ok(classTarget);
  assert.equal(classTarget.closingLine, 23);
  assert.equal(classTarget.label, "OrderService");

  // Enclosing range lookup when cursor is at closing brace line 18 should pick innermost `processOrder()`
  const enclosing = findEnclosingRangeForLine(18, ranges, lines);
  assert.equal(enclosing?.startLine, 1);
});

test("resolveBottomFoldTargets does not shift closing brace into adjacent outer closing brace", () => {
  const lines = [
    "public class AppAuthController {",
    "  public void login() {",
    "    a();",
    "    b();",
    "    c();",
    "    d();",
    "    e();",
    "  }",
    "}",
  ];

  // Both ranges already end directly on their closing `}` lines (7 and 8)
  const ranges = [
    { startLine: 0, endLine: 8 },
    { startLine: 1, endLine: 7 },
  ];

  const targets = resolveBottomFoldTargets({
    ranges,
    lines,
    minLines: 6,
  });

  assert.equal(targets.length, 2);
  const methodTarget = targets.find((t) => t.startLine === 1);
  const classTarget = targets.find((t) => t.startLine === 0);
  assert.equal(methodTarget?.closingLine, 7);
  assert.equal(classTarget?.closingLine, 8);
});

test("analyzeBraceBlocks detects 2-line empty blocks like `if () {\\n}` and marks provideRange true", () => {
  const source = [
    "public class Demo {",
    "    public void test() {",
    "        if (ok) {",
    "        }",
    "        // string with { brace }",
    '        String s = "{\\n}";',
    "    }",
    "}",
  ].join("\n");

  const blocks = analyzeBraceBlocks(source, "java");
  const emptyIf = blocks.find((b) => b.startLine === 2 && b.endLine === 3);
  assert.ok(emptyIf);
  assert.equal(emptyIf.provideRange, true);

  // Regular multi-line method block should not overwrite LSP FoldingRange
  const methodBlock = blocks.find((b) => b.startLine === 1 && b.endLine === 6);
  assert.ok(methodBlock);
  assert.equal(methodBlock.provideRange, false);
});

test("supports `above` vs `below` alignment and 3 customizable display parts", () => {
  const lines = [
    "public class Demo {",
    "    if (ok) {",
    "    }",
    "",
    "}",
  ];
  const ranges = [{ startLine: 1, endLine: 2 }];

  const belowTargets = resolveBottomFoldTargets({
    ranges,
    lines,
    minLines: 2,
    position: "below",
  });
  assert.equal(belowTargets.length, 1);
  assert.equal(belowTargets[0].closingLine, 2);
  assert.equal(belowTargets[0].codeLensLine, 3);
  assert.equal(belowTargets[0].indentPadCount, 4); // blank line indent 0 vs closing `}` indent 4

  const aboveTargets = resolveBottomFoldTargets({
    ranges,
    lines,
    minLines: 2,
    position: "above",
  });
  assert.equal(aboveTargets.length, 1);
  assert.equal(aboveTargets[0].codeLensLine, 2);
  assert.equal(aboveTargets[0].indentPadCount, 0);

  // Default display: arrow + line count (no label), padded with 4 NBSP for below alignment
  const defaultBelowText = formatBottomFoldText(
    belowTargets[0],
    {
      showArrow: true,
      showLabel: false,
      showLineCount: true,
      arrowIcon: "$(fold-up)",
      customArrowText: "⌃",
    },
    "codelens",
  );
  assert.equal(defaultBelowText, "\u00A0\u00A0\u00A0\u00A0$(fold-up) 2 lines");

  // With label enabled + custom arrow on above position
  const fullAboveText = formatBottomFoldText(
    aboveTargets[0],
    {
      showArrow: true,
      showLabel: true,
      showLineCount: true,
      arrowIcon: "custom",
      customArrowText: "▲",
    },
    "codelens",
  );
  assert.equal(fullAboveText, "▲ if (ok) (2 lines)");

  // InlayHint maps codicon to clean Unicode arrow
  const inlayText = formatBottomFoldText(
    aboveTargets[0],
    {
      showArrow: true,
      showLabel: false,
      showLineCount: true,
      arrowIcon: "$(fold-up)",
      customArrowText: "⌃",
    },
    "inlayHint",
  );
  assert.equal(inlayText, "⌃ 2L");
});

test("normalizeCustomSvg sanitizes script/events and fills default xmlns/size", () => {
  assert.equal(normalizeCustomSvg("not svg"), undefined);

  const normalized = normalizeCustomSvg(
    '<svg viewBox="0 0 16 16" onclick="alert(1)"><script>bad()</script><path d="M4 10l4-4 4 4"/></svg>',
  );
  assert.ok(normalized);
  assert.ok(normalized.includes('xmlns="http://www.w3.org/2000/svg"'));
  assert.ok(normalized.includes('width="14"'));
  assert.ok(normalized.includes('height="14"'));
  assert.equal(normalized.includes("<script"), false);
  assert.equal(normalized.includes("onclick"), false);
});
