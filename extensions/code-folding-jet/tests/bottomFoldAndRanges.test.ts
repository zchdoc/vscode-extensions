import assert from "node:assert/strict";
import test from "node:test";
import { findEnclosingRangeForLine, resolveBottomFoldTargets } from "../src/core/bottomFoldResolver";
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
