import assert from "node:assert/strict";
import test from "node:test";
import { analyzeJson } from "../src/analyzers/jsonAnalyzer";
import { DEFAULT_CONFIG } from "../src/core/types";

test("computes JSON key count and preferred id/name summary when showFirstKey is false", () => {
  const source = [
    "{",
    '  "status": "ok",',
    '  "user": {',
    '    "role": "admin",',
    '    "id": 1001,',
    '    "name": "Alice"',
    "  },",
    '  "items": [',
    "    1,",
    "    2,",
    "    3",
    "  ]",
    "}",
  ].join("\n");

  const ranges = analyzeJson(source, {
    ...DEFAULT_CONFIG.json,
    showKeyCount: true,
    showFirstKey: false,
    preferredSummaryKeys: ["id", "name"],
  });

  const rootObj = ranges.find((r) => r.startLine === 0);
  assert.equal(rootObj?.summary, "3 keys");

  const userObj = ranges.find((r) => r.startLine === 2);
  assert.equal(userObj?.summary, "id: 1001 · 3 keys");

  const itemsArr = ranges.find((r) => r.startLine === 7);
  assert.equal(itemsArr?.summary, "3 items");
});

test("always shows first key when showFirstKey is true and handles JSONC comments", () => {
  const source = [
    "{",
    "  // comment with { fake }",
    '  "firstProp": "hello",',
    '  "id": 99',
    "}",
  ].join("\n");

  const ranges = analyzeJson(source, {
    showKeyCount: true,
    showFirstKey: true,
    preferredSummaryKeys: ["id", "name"],
  });

  assert.equal(ranges.length, 1);
  assert.equal(ranges[0].summary, 'firstProp: "hello" · 2 keys');
});
