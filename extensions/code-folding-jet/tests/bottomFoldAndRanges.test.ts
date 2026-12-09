import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { analyzeBat } from "../src/analyzers/batAnalyzer";
import { analyzeBraceBlocks } from "../src/analyzers/braceBlockAnalyzer";
import { analyzeDocumentText, selectAutoFoldRanges } from "../src/analyzers/documentAnalyzer";
import {
  extractHeaderLabel,
  findEnclosingRangeForLine,
  formatBottomFoldHoverContent,
  formatBottomFoldText,
  resolveBottomFoldTargets,
} from "../src/core/bottomFoldResolver";
import { computeIndentationRanges } from "../src/core/indentationRanges";
import { normalizeCustomSvg } from "../src/core/svgUtils";
import { DEFAULT_CONFIG } from "../src/core/types";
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
  assert.equal(defaultBelowText, "\u200B\u2007\u2007\u2007\u2007$(fold-up) 2 lines");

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

test("computeIndentationRanges preserves function, param(), and hashtable folding in PowerShell", () => {
  const lines = [
    "function Add-ZchStartupMark {",
    "    param(",
    "        [string]$Label,",
    "        [string]$Note = ''",
    "    )",
    "    $ms = $__zchProfileStepSw.Elapsed.TotalMilliseconds",
    "    [void]$__zchProfileTimings.Add([PSCustomObject]@{",
    "        Label = $Label",
    "        Ms    = $ms",
    "        Note  = $Note",
    "    })",
    "    $__zchProfileStepSw.Restart()",
    "}",
  ];

  const ranges = computeIndentationRanges(lines);
  assert.ok(ranges.some((r) => r.startLine === 0 && r.endLine === 11));
  assert.ok(ranges.some((r) => r.startLine === 1 && r.endLine === 3));
  assert.ok(ranges.some((r) => r.startLine === 6 && r.endLine === 9));
});

test("PowerShell analyzer handles hyphenated names, Windows backslash paths, globs, and emits provideRange", () => {
  const source = [
    "# File header line 1",
    "# File header line 2",
    "<#",
    ".SYNOPSIS",
    "PowerShell help block",
    "#>",
    "function Add-ZchStartupMark {",
    "    param(",
    "        [string]$Path = 'E:\\dir\\sub\\'",
    "    )",
    "    Remove-Item C:/temp/*",
    "    if ($Path -eq 'C:\\') {",
    '        Write-Host "`"ok`""',
    "    }",
    "}",
  ].join("\n");

  const analysis = analyzeDocumentText(source, "powershell", DEFAULT_CONFIG);

  // Hyphenated PowerShell function label is preserved completely (not truncated at `-`)
  assert.equal(extractHeaderLabel("function Add-ZchStartupMark {"), "function Add-ZchStartupMark");
  assert.equal(extractHeaderLabel("function global:prompt {"), "function global:prompt");

  // Function, param(), and inner if {} are all emitted with provideRange: true
  const fnBlock = analysis.ranges.find(
    (r) => r.category === "braceBlock" && r.startLine === 6 && r.endLine === 14,
  );
  assert.ok(fnBlock);
  assert.equal(fnBlock.provideRange, true);

  const paramBlock = analysis.ranges.find(
    (r) => r.category === "braceBlock" && r.startLine === 7 && r.endLine === 9,
  );
  assert.ok(paramBlock);
  assert.equal(paramBlock.provideRange, true);

  const ifBlock = analysis.ranges.find(
    (r) => r.category === "braceBlock" && r.startLine === 11 && r.endLine === 13,
  );
  assert.ok(ifBlock);
  assert.equal(ifBlock.provideRange, true);

  // <# .SYNOPSIS ... #> is recognized as docComment
  assert.ok(
    analysis.ranges.some((r) => r.category === "docComment" && r.startLine === 2 && r.endLine === 5),
  );
});

test("CMD / Batch analyzer detects :label subroutines, early conditional exits, parenthesized blocks, and comments", () => {
  const source = [
    "@echo off",
    ":: ==========================",
    ":: Batch script file header",
    ":: ==========================",
    "",
    ":: #region Helpers",
    ":build_app",
    "setlocal",
    'if "%~1"=="" (',
    "  echo Missing target",
    "  exit /b 1",
    ") else (",
    "  echo Building %~1",
    ")",
    "endlocal",
    "exit /b 0",
    "",
    "REM -----------------------",
    "REM Next subroutine banner",
    "REM -----------------------",
    ":clean_app",
    "del /q out\\*.*",
    "goto :eof",
    ":: #endregion",
  ].join("\n");

  const lines = source.split("\n");
  const batRanges = analyzeBat(lines);
  const fullAnalysis = analyzeDocumentText(source, "bat", DEFAULT_CONFIG);

  // Subroutine `:build_app` spans lines 6..15 (does NOT stop early at conditional `exit /b 1` on line 10)
  const buildSub = batRanges.find((r) => r.category === "methodBody" && r.startLine === 6);
  assert.ok(buildSub);
  assert.equal(buildSub.endLine, 15);
  assert.equal(buildSub.provideRange, true);
  assert.equal(extractHeaderLabel(":build_app"), ":build_app");

  // Subroutine `:clean_app` spans lines 20..22
  const cleanSub = batRanges.find((r) => r.category === "methodBody" && r.startLine === 20);
  assert.ok(cleanSub);
  assert.equal(cleanSub.endLine, 22);

  // `if (...)` and `) else (...)` parenthesized blocks
  assert.ok(batRanges.some((r) => r.category === "braceBlock" && r.startLine === 8 && r.endLine === 11));
  assert.ok(batRanges.some((r) => r.category === "braceBlock" && r.startLine === 11 && r.endLine === 13));

  // File header after `@echo off` and `:: #region`
  assert.ok(
    fullAnalysis.ranges.some((r) => r.category === "fileHeader" && r.startLine === 1 && r.endLine === 3),
  );
  assert.ok(
    fullAnalysis.ranges.some((r) => r.category === "customRegion" && r.startLine === 5 && r.endLine === 23),
  );
});

test("formatBottomFoldHoverContent supports icon-only, custom SVG, icon+count, and full combinations", () => {
  const target = {
    startLine: 19,
    endLine: 30,
    closingLine: 31,
    codeLensLine: 32,
    indentPadCount: 0,
    lineCount: 13,
    label: "function Add-ZchStartupMark",
  };
  const displayOpts = {
    arrowIcon: "$(fold-up)",
    customArrowText: "⌃",
  };
  const sampleSvg =
    '<svg viewBox="0 0 16 16" stroke="currentColor"><path d="M4 10l4-4 4 4"/></svg>';

  // 1. Arrow icon only
  assert.equal(
    formatBottomFoldHoverContent(
      target,
      displayOpts,
      {
        showIcon: true,
        useCustomSvg: true,
        showActionText: false,
        showLabel: false,
        showLineCount: false,
        showLineRange: false,
      },
      "",
    ),
    "$(fold-up)",
  );

  // 2. Custom SVG icon only (replaces currentColor so dark themes remain visible)
  const svgOnly = formatBottomFoldHoverContent(
    target,
    displayOpts,
    {
      showIcon: true,
      useCustomSvg: true,
      showActionText: false,
      showLabel: false,
      showLineCount: false,
      showLineRange: false,
    },
    sampleSvg,
  );
  assert.match(svgOnly, /^!\[fold\]\(data:image\/svg\+xml;base64,[A-Za-z0-9+/=]+\)$/);

  // 3. Default Hover: arrow + line count
  assert.equal(
    formatBottomFoldHoverContent(target, displayOpts, DEFAULT_CONFIG.bottomFold.hover, ""),
    "$(fold-up) 13 lines",
  );

  // 4. Custom SVG + line count
  const svgWithCount = formatBottomFoldHoverContent(
    target,
    displayOpts,
    DEFAULT_CONFIG.bottomFold.hover,
    sampleSvg,
  );
  assert.match(svgWithCount, /^!\[fold\]\(data:image\/svg\+xml;base64,[A-Za-z0-9+/=]+\) 13 lines$/);

  // 5. Full combination: icon + Fold + label + (lines X-Y, N lines)
  assert.equal(
    formatBottomFoldHoverContent(
      target,
      displayOpts,
      {
        showIcon: true,
        useCustomSvg: false,
        showActionText: true,
        showLabel: true,
        showLineCount: true,
        showLineRange: true,
      },
      sampleSvg,
    ),
    "$(fold-up) Fold `function Add-ZchStartupMark` (lines 20–32, 13 lines)",
  );
});

test("all auto-fold-on-open settings default to false in both DEFAULT_CONFIG and package.json", () => {
  assert.equal(DEFAULT_CONFIG.autoFoldOnOpen, false);
  assert.equal(DEFAULT_CONFIG.inline.enabled, false);
  assert.equal(DEFAULT_CONFIG.inline.dataUris, false);
  assert.equal(DEFAULT_CONFIG.inline.markdownLinks, false);
  assert.equal(DEFAULT_CONFIG.inline.htmlStyleAttribute, false);

  for (const val of Object.values(DEFAULT_CONFIG.general)) {
    assert.equal(val, false);
  }
  for (const val of Object.values(DEFAULT_CONFIG.java)) {
    assert.equal(val, false);
  }
  for (const val of Object.values(DEFAULT_CONFIG.markdown)) {
    assert.equal(val, false);
  }
  for (const val of Object.values(DEFAULT_CONFIG.kubernetes)) {
    assert.equal(val, false);
  }

  // Analyzing a rich file under DEFAULT_CONFIG selects zero auto-fold ranges
  const sampleJava = [
    "/* Header */",
    "import java.util.List;",
    "public class A {",
    "  public int getX() {",
    "    return 1;",
    "  }",
    "}",
  ].join("\n");
  const analysis = analyzeDocumentText(sampleJava, "java", DEFAULT_CONFIG);
  assert.equal(selectAutoFoldRanges(analysis.ranges, DEFAULT_CONFIG).length, 0);

  // Verify package.json contribution defaults match
  const pkgPath = path.resolve(__dirname, "../../package.json");
  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  const props = pkg.contributes.configuration.properties;
  const autoFoldKeys = [
    "jetfold.autoFoldOnOpen",
    "jetfold.general.fileHeader",
    "jetfold.general.imports",
    "jetfold.general.documentationComments",
    "jetfold.general.methodBodies",
    "jetfold.general.customFoldingRegions",
    "jetfold.general.multilineComments",
    "jetfold.general.endOfLineCommentsSequence",
    "jetfold.java.oneLineMethods",
    "jetfold.java.simplePropertyAccessors",
    "jetfold.java.innerClasses",
    "jetfold.java.anonymousClasses",
    "jetfold.java.annotations",
    "jetfold.java.jpaQueries",
    "jetfold.markdown.collapseFrontMatter",
    "jetfold.markdown.collapseTables",
    "jetfold.markdown.collapseCodeFences",
    "jetfold.markdown.collapseToc",
    "jetfold.kubernetes.envVar",
    "jetfold.kubernetes.execAction",
    "jetfold.inline.enabled",
    "jetfold.inline.dataUris",
    "jetfold.inline.markdownLinks",
    "jetfold.inline.htmlStyleAttribute",
  ];
  for (const key of autoFoldKeys) {
    assert.equal(props[key]?.default, false, `Expected ${key} default to be false in package.json`);
  }
});
