import assert from "node:assert/strict";
import test from "node:test";
import { analyzeInlineFolds } from "../src/analyzers/inlineAnalyzer";
import { analyzeMarkdown } from "../src/analyzers/markdownAnalyzer";
import { analyzeYamlK8s } from "../src/analyzers/yamlK8sAnalyzer";

test("detects Markdown front matter, TOC, pipe table, and code fence", () => {
  const lines = [
    "---",
    "title: JetFold",
    "version: 1",
    "---",
    "",
    "## Table of Contents",
    "- [Intro](#intro)",
    "- [Usage](#usage)",
    "",
    "## Intro",
    "| Key | Value |",
    "| --- | --- |",
    "| a   | 1 |",
    "| b   | 2 |",
    "",
    "```ts",
    "const x = 1;",
    "console.log(x);",
    "```",
  ];

  const ranges = analyzeMarkdown(lines);
  assert.ok(
    ranges.some((r) => r.category === "markdownFrontMatter" && r.startLine === 0 && r.endLine === 3),
  );
  assert.ok(
    ranges.some((r) => r.category === "markdownToc" && r.startLine === 5 && r.endLine === 7),
  );
  const table = ranges.find((r) => r.category === "markdownTable");
  assert.ok(table);
  assert.equal(table.startLine, 10);
  assert.equal(table.endLine, 13);
  assert.equal(table.summary, "table · 2 rows");

  const fence = ranges.find((r) => r.category === "markdownCodeFence");
  assert.ok(fence);
  assert.equal(fence.startLine, 15);
  assert.equal(fence.endLine, 18);
  assert.equal(fence.summary, "ts · 2 lines");
});

test("detects Kubernetes EnvVar and ExecAction with length limit", () => {
  const lines = [
    "env:",
    "  - name: SPRING_DATASOURCE_URL",
    '    value: "jdbc:postgresql://localhost:5432/app"',
    "  - name: DB_PASS",
    "    valueFrom:",
    "      secretKeyRef:",
    "        name: db-secret",
    "livenessProbe:",
    "  exec:",
    "    command:",
    "      - sh",
    "      - -c",
    "      - cat /tmp/healthy",
  ];

  const ranges = analyzeYamlK8s(lines, 20);
  const envs = ranges.filter((r) => r.category === "yamlEnvVar");
  assert.equal(envs.length, 2);
  assert.equal(envs[0].startLine, 1);
  assert.equal(envs[0].endLine, 2);
  assert.ok((envs[0].summary?.length ?? 0) <= 20);

  assert.equal(envs[1].startLine, 3);
  assert.equal(envs[1].endLine, 6);
  assert.equal(envs[1].summary, "DB_PASS=<valueFrom>");

  const exec = ranges.find((r) => r.category === "yamlExecAction");
  assert.ok(exec);
  assert.equal(exec.startLine, 8);
  assert.equal(exec.endLine, 12);
  assert.ok((exec.summary?.length ?? 0) <= 20);
});

test("detects inline folds for Data URIs, Markdown links, and HTML style attributes", () => {
  const mdLines = [
    "See [Documentation](https://example.com/very/long/documentation/path/for/jetfold).",
    "```html",
    "[NotFoldedInsideFence](https://example.com/very/long/url/should/not/fold)",
    "```",
  ];

  const mdInline = analyzeInlineFolds(mdLines, "markdown", {
    enabled: true,
    dataUris: true,
    markdownLinks: true,
    htmlStyleAttribute: true,
    minLength: 20,
  });
  assert.equal(mdInline.length, 1);
  assert.equal(mdInline[0].kind, "markdownLink");
  assert.equal(mdInline[0].line, 0);

  const vueLines = [
    '<img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk" />',
    '<div style="display: flex; align-items: center; justify-content: space-between; padding: 12px;"></div>',
  ];
  const vueInline = analyzeInlineFolds(vueLines, "vue", {
    enabled: true,
    dataUris: true,
    markdownLinks: false,
    htmlStyleAttribute: true,
    minLength: 20,
  });
  assert.equal(vueInline.length, 2);
  assert.equal(vueInline[0].kind, "dataUri");
  assert.equal(vueInline[1].kind, "htmlStyle");
});
