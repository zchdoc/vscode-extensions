import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { combineClassAndMethodPaths, joinPaths, splitPathSegments } from "../src/pathUtils";

describe("joinPaths", () => {
  it("joins class and method paths with a single slash", () => {
    assert.equal(joinPaths("/api", "/users"), "/api/users");
    assert.equal(joinPaths("/api/", "/users"), "/api/users");
    assert.equal(joinPaths("/api", "users"), "/api/users");
    assert.equal(joinPaths("api", "users"), "/api/users");
  });

  it("treats empty parts as the root or the other path", () => {
    assert.equal(joinPaths("", ""), "/");
    assert.equal(joinPaths("/api", ""), "/api");
    assert.equal(joinPaths("", "/users"), "/users");
    assert.equal(joinPaths("/", "/"), "/");
    assert.equal(joinPaths("/", "users"), "/users");
  });

  it("collapses duplicate slashes and trims whitespace", () => {
    assert.equal(joinPaths(" /api/ ", "//users//"), "/api/users");
    assert.equal(joinPaths("/api/v1", "/users/{id}"), "/api/v1/users/{id}");
  });

  it("does not split slash characters inside ${...} placeholders", () => {
    assert.deepEqual(splitPathSegments("${Api.USERS}"), ["${Api.USERS}"]);
    assert.equal(joinPaths("/api", "${Api.USERS}"), "/api/${Api.USERS}");
  });
});

describe("combineClassAndMethodPaths", () => {
  it("returns the cartesian product of class and method path arrays", () => {
    assert.deepEqual(combineClassAndMethodPaths(["/api", "/legacy"], ["/users", "/accounts"]), [
      "/api/users",
      "/api/accounts",
      "/legacy/users",
      "/legacy/accounts",
    ]);
  });

  it("uses an empty segment when one side has no paths", () => {
    assert.deepEqual(combineClassAndMethodPaths(["/api"], [""]), ["/api"]);
    assert.deepEqual(combineClassAndMethodPaths([], ["/users"]), ["/users"]);
    assert.deepEqual(combineClassAndMethodPaths([], []), ["/"]);
  });

  it("deduplicates identical combinations", () => {
    assert.deepEqual(combineClassAndMethodPaths(["/api/", "/api"], ["/users", "users"]), [
      "/api/users",
    ]);
  });
});
