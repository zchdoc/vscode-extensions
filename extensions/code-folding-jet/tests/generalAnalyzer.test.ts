import assert from "node:assert/strict";
import test from "node:test";
import { analyzeDocumentText } from "../src/analyzers/documentAnalyzer";
import { analyzeGeneral } from "../src/analyzers/generalAnalyzer";
import {
  parseLanguageConfigurationJsonc,
  resolveCanonicalLanguageId,
} from "../src/analyzers/languageFamily";
import { DEFAULT_CONFIG } from "../src/core/types";

test("detects JetBrains <editor-fold> and #region custom folding regions", () => {
  const source = [
    "//<editor-fold desc=\"Helper Methods\">",
    "function helperA() {}",
    "function helperB() {}",
    "//</editor-fold>",
    "",
    "// #region Database",
    "const db = 1;",
    "// #endregion",
  ];

  const ranges = analyzeGeneral(source, "typescript");
  const regions = ranges.filter((r) => r.category === "customRegion");

  assert.equal(regions.length, 2);
  assert.deepEqual(
    { start: regions[0].startLine, end: regions[0].endLine, summary: regions[0].summary },
    { start: 0, end: 3, summary: "Helper Methods" },
  );
  assert.deepEqual(
    { start: regions[1].startLine, end: regions[1].endLine, summary: regions[1].summary },
    { start: 5, end: 7, summary: "Database" },
  );
  assert.equal(regions[0].provideRange, true);
  assert.equal(regions[0].kind, "region");
});

test("detects file header, javadoc, multiline comment, and consecutive // comments", () => {
  const source = [
    "/*",
    " * Copyright 2026 Acme Corp",
    " */",
    "package com.acme;",
    "",
    "/**",
    " * Service javadoc",
    " */",
    "class Demo {",
    "  /* internal",
    "     note */",
    "  // line 1",
    "  // line 2",
    "  // line 3",
    "}",
  ];

  const ranges = analyzeGeneral(source, "java");

  assert.ok(ranges.some((r) => r.category === "fileHeader" && r.startLine === 0 && r.endLine === 2));
  assert.ok(ranges.some((r) => r.category === "docComment" && r.startLine === 5 && r.endLine === 7));
  assert.ok(
    ranges.some((r) => r.category === "multilineComment" && r.startLine === 9 && r.endLine === 10),
  );
  assert.ok(
    ranges.some((r) => r.category === "lineCommentSequence" && r.startLine === 11 && r.endLine === 13),
  );
});

test("detects grouped imports across Java, Go, Python, Rust, and C++", () => {
  const javaLines = [
    "package demo;",
    "import java.util.List;",
    "import java.util.Map;",
    "",
    "import org.springframework.web.bind.annotation.GetMapping;",
    "",
    "public class A {}",
  ];
  const javaImports = analyzeGeneral(javaLines, "java").filter((r) => r.category === "imports");
  assert.equal(javaImports.length, 1);
  assert.equal(javaImports[0].startLine, 1);
  assert.equal(javaImports[0].endLine, 4);

  const goLines = [
    "package main",
    "import (",
    '  "fmt"',
    '  "net/http"',
    ")",
    "func main() {}",
  ];
  const goImports = analyzeGeneral(goLines, "go").filter((r) => r.category === "imports");
  assert.equal(goImports.length, 1);
  assert.equal(goImports[0].startLine, 1);
  assert.equal(goImports[0].endLine, 4);

  const pyLines = [
    "#!/usr/bin/env python3",
    '"""Module header',
    'docstring"""',
    "import os",
    "from pathlib import Path",
    "def run():",
    "    pass",
  ];
  const pyRanges = analyzeGeneral(pyLines, "python");
  assert.ok(pyRanges.some((r) => r.category === "fileHeader" && r.startLine === 1 && r.endLine === 2));
  assert.ok(pyRanges.some((r) => r.category === "imports" && r.startLine === 3 && r.endLine === 4));

  const rustLines = [
    "/// Doc line 1",
    "/// Doc line 2",
    "use std::collections::HashMap;",
    "use std::io;",
    "fn main() {}",
  ];
  const rustRanges = analyzeGeneral(rustLines, "rust");
  assert.ok(rustRanges.some((r) => r.category === "docComment" && r.startLine === 0 && r.endLine === 1));
  assert.ok(rustRanges.some((r) => r.category === "imports" && r.startLine === 2 && r.endLine === 3));

  const cppLines = ["#include <vector>", "#include <string>", "int main() { return 0; }"];
  const cppRanges = analyzeGeneral(cppLines, "cpp");
  assert.ok(cppRanges.some((r) => r.category === "imports" && r.startLine === 0 && r.endLine === 1));
});

test("maps variant VS Code language IDs (dockercompose, snippets, cuda-cpp, mdx) to optimal folding families", () => {
  assert.equal(resolveCanonicalLanguageId("dockercompose"), "yaml");
  assert.equal(resolveCanonicalLanguageId("snippets"), "jsonc");
  assert.equal(resolveCanonicalLanguageId("cuda-cpp"), "cpp");
  assert.equal(resolveCanonicalLanguageId("mdx"), "markdown");

  // `dockercompose` automatically inherits YAML / K8s folding
  const composeYaml = [
    "services:",
    "  web:",
    "    environment:",
    "      - name: APP_ENV",
    "        value: production",
  ].join("\n");
  const composeAnalysis = analyzeDocumentText(composeYaml, "dockercompose", DEFAULT_CONFIG);
  assert.ok(composeAnalysis.ranges.some((r) => r.category === "yamlEnvVar"));

  // `snippets` automatically inherits JSONC key/item summary folding
  const snippetJsonc = [
    "{",
    "  // VS Code snippet",
    '  "Print": {',
    '    "prefix": "log",',
    '    "body": ["console.log($1);"]',
    "  }",
    "}",
  ].join("\n");
  const snippetAnalysis = analyzeDocumentText(snippetJsonc, "snippets", DEFAULT_CONFIG);
  assert.ok(snippetAnalysis.ranges.some((r) => r.category === "jsonObject" && r.summary?.includes("key")));
});

test("parseLanguageConfigurationJsonc strips JSONC comments/trailing commas and drives unknown language folding", () => {
  const rawJsonc = `\uFEFF{
    // Line comment inside language-configuration.json
    "comments": {
      "lineComment": ";",
      /* Multi-line comment */
      "blockComment": ["{-", "-}"],
    },
    "brackets": [
      ["{", "}"],
      ["(", ")"],
    ],
    "folding": {
      "markers": {
        "start": "^\\\\s*;\\\\s*BEGIN\\\\b",
        "end": "^\\\\s*;\\\\s*END\\\\b",
      },
    },
  }`;

  const dynamicSyntax = parseLanguageConfigurationJsonc(rawJsonc, "mycustomdsl", "My Custom DSL");
  assert.ok(dynamicSyntax);
  assert.equal(dynamicSyntax.lineComment, ";");
  assert.deepEqual(dynamicSyntax.blockComment, ["{-", "-}"]);
  assert.equal(dynamicSyntax.hasBraces, true);

  const customSource = [
    "; Header line 1",
    "; Header line 2",
    "",
    "{- multi-line",
    "   custom block comment -}",
    "; BEGIN SectionA",
    "rule alpha {",
    '  ; brace inside comment { ignored }',
    "  step = 1",
    "}",
    "; END",
  ].join("\n");

  const analysis = analyzeDocumentText(customSource, "mycustomdsl", DEFAULT_CONFIG, dynamicSyntax);
  assert.ok(analysis.ranges.some((r) => r.category === "fileHeader" && r.startLine === 0 && r.endLine === 1));
  assert.ok(
    analysis.ranges.some((r) => r.category === "multilineComment" && r.startLine === 3 && r.endLine === 4),
  );
  assert.ok(
    analysis.ranges.some((r) => r.category === "customRegion" && r.startLine === 5 && r.endLine === 10),
  );
  assert.ok(
    analysis.ranges.some(
      (r) => r.category === "braceBlock" && r.startLine === 6 && r.endLine === 9 && r.provideRange === true,
    ),
  );
});
