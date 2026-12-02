import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseSpringEndpoints } from "../src/javaParser";

function pathsOf(source: string): string[] {
  return parseSpringEndpoints(source).map((item) => `${item.httpMethods.join(",")} ${item.path}`);
}

describe("parseSpringEndpoints", () => {
  it("concatenates class-level and method-level paths and jumps to the method name", () => {
    const source = `
      package com.example;

      import org.springframework.web.bind.annotation.GetMapping;
      import org.springframework.web.bind.annotation.RequestMapping;
      import org.springframework.web.bind.annotation.RestController;

      @RestController
      @RequestMapping("/api/users")
      public class UserController {
          @GetMapping("/{id}")
          public User getById(@PathVariable String id) {
              return null;
          }
      }
    `;
    const endpoints = parseSpringEndpoints(source);
    assert.equal(endpoints.length, 1);
    assert.deepEqual(endpoints[0].httpMethods, ["GET"]);
    assert.equal(endpoints[0].path, "/api/users/{id}");
    assert.equal(endpoints[0].className, "UserController");
    assert.equal(endpoints[0].methodName, "getById");
    assert.equal(endpoints[0].packageName, "com.example");
    const lines = source.split("\n");
    const lineIndex = lines.findIndex((line) => line.includes("public User getById"));
    const character = lines[lineIndex].indexOf("getById");
    assert.equal(endpoints[0].methodStart.line, lineIndex);
    assert.equal(endpoints[0].methodStart.character, character);
  });

  it("handles array paths, RequestMapping.method, and shortcut annotations", () => {
    const source = `
      @Controller
      @RequestMapping(value = {"/api", "/legacy"})
      public class DeviceController {
          @RequestMapping(value = {"/start", "/run"}, method = RequestMethod.POST)
          public void start() {}

          @GetMapping(path = "/state")
          public void state() {}

          @DeleteMapping
          public void deleteAll() {}
      }
    `;
    const found = pathsOf(source).sort();
    assert.deepEqual(found, [
      "DELETE /api",
      "DELETE /legacy",
      "GET /api/state",
      "GET /legacy/state",
      "POST /api/run",
      "POST /api/start",
      "POST /legacy/run",
      "POST /legacy/start",
    ]);
  });

  it("inherits class-level RequestMapping methods when the method has no method attribute", () => {
    const source = `
      @RestController
      @RequestMapping(value = "/health", method = RequestMethod.GET)
      public class HealthController {
          @RequestMapping
          public String ok() { return "ok"; }
      }
    `;
    assert.deepEqual(pathsOf(source), ["GET /health"]);
  });

  it("does not treat comments or string literals as mappings", () => {
    const source = `
      @RestController
      public class DemoController {
          // @GetMapping("/from-comment")
          /* @PostMapping("/from-block") */
          public static final String SAMPLE = "@GetMapping(\\"/from-string\\")";
          /**
           * @GetMapping("/from-javadoc")
           */
          @GetMapping("/real")
          public String real() {
              String text = """
                  @GetMapping("/from-text-block")
                  """;
              return text;
          }
      }
    `;
    assert.deepEqual(pathsOf(source), ["GET /real"]);
  });

  it("supports package-private methods, generics, and nested controllers", () => {
    const source = `
      public class Outer {
          @RestController
          @RequestMapping("/inner")
          public static class InnerController {
              @GetMapping("/items")
              Map<String, List<Item>> list() { return null; }

              @PostMapping("/items")
              public <T> T create(@RequestBody T body) { return body; }
          }
      }
    `;
    const endpoints = parseSpringEndpoints(source);
    assert.equal(endpoints.length, 2);
    assert.deepEqual(endpoints.map((e) => `${e.className} ${e.methodName} ${e.path}`).sort(), [
      "InnerController create /inner/items",
      "InnerController list /inner/items",
    ]);
  });

  it("ignores annotations that are not Spring mapping annotations on non-controller types", () => {
    const source = `
      public class JustAClass {
          @Override
          public String toString() { return "x"; }
      }
    `;
    assert.deepEqual(parseSpringEndpoints(source), []);
  });

  it("treats @RequestMapping without a method as all HTTP methods", () => {
    const source = `
      @RestController
      public class FallbackController {
          @RequestMapping("/any")
          public String any() { return "ok"; }
      }
    `;
    assert.deepEqual(pathsOf(source), ["* /any"]);
  });

  it("scans interfaces with mapping methods", () => {
    const source = `
      @RequestMapping("/api/tokens")
      public interface TokenApi {
          @GetMapping("/{id}")
          String get(@PathVariable String id);
      }
    `;
    const endpoints = parseSpringEndpoints(source);
    assert.equal(endpoints.length, 1);
    assert.equal(endpoints[0].className, "TokenApi");
    assert.equal(endpoints[0].path, "/api/tokens/{id}");
    assert.deepEqual(endpoints[0].httpMethods, ["GET"]);
  });
});
