import assert from "node:assert/strict";
import test from "node:test";
import { analyzeJava } from "../src/analyzers/javaAnalyzer";

test("detects Java annotations, JPA @Query, getters/setters, one-line methods, inner & anonymous classes", () => {
  const source = [
    "@RestController",
    "@RequestMapping(\"/api/orders\")",
    "public class OrderController {",
    "  private String name;",
    "",
    "  public String getName() {",
    "    return this.name;",
    "  }",
    "",
    "  public int doubleValue(int x) {",
    "    return x * 2;",
    "  }",
    "",
    "  @Query(\"\"\"",
    "      SELECT o FROM Order o",
    "      WHERE o.status = :status",
    "      \"\"\")",
    "  public void runTask() {",
    "    Runnable r = new Runnable() {",
    "      @Override",
    "      public void run() {",
    "        System.out.println(\"hi\");",
    "      }",
    "    };",
    "  }",
    "",
    "  public static class InnerDto {",
    "    int id;",
    "  }",
    "}",
  ].join("\n");

  const ranges = analyzeJava(source, source.split("\n"));

  // Stacked annotations on lines 0..1
  const stackedAnno = ranges.find(
    (r) => r.category === "javaAnnotation" && r.startLine === 0 && r.endLine === 1,
  );
  assert.ok(stackedAnno);
  assert.equal(stackedAnno.summary, "2 annotations");

  // Simple getter on lines 5..7
  const getter = ranges.find(
    (r) => r.category === "javaSimpleAccessor" && r.startLine === 5 && r.endLine === 7,
  );
  assert.ok(getter);
  assert.equal(getter.summary, "{ return this.name; }");

  // One-line method on lines 9..11
  const oneLine = ranges.find(
    (r) => r.category === "javaOneLineMethod" && r.startLine === 9 && r.endLine === 11,
  );
  assert.ok(oneLine);
  assert.equal(oneLine.summary, "{ return x * 2; }");

  // JPA @Query text block on lines 13..16
  assert.ok(ranges.some((r) => r.category === "jpaQuery" && r.startLine === 13 && r.endLine === 16));

  // Anonymous class on lines 18..23
  assert.ok(
    ranges.some((r) => r.category === "javaAnonymousClass" && r.startLine === 18 && r.endLine === 23),
  );

  // Inner class on lines 26..28
  assert.ok(
    ranges.some((r) => r.category === "javaInnerClass" && r.startLine === 26 && r.endLine === 28),
  );
});
