import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  getMappingAttributes,
  parseAnnotation,
  type MappingAttributes,
} from "../src/annotationParser";
import { tokenizeJava } from "../src/javaTokenizer";

function mappingFrom(source: string): MappingAttributes {
  const tokens = tokenizeJava(source);
  const parsed = parseAnnotation(tokens, 0);
  assert.ok(parsed, `failed to parse annotation: ${source}`);
  return getMappingAttributes(parsed.annotation);
}

describe("annotation path attributes", () => {
  it("treats a missing or empty argument list as an empty path", () => {
    assert.deepEqual(mappingFrom("@GetMapping"), { paths: [""], methods: ["GET"] });
    assert.deepEqual(mappingFrom("@GetMapping()"), { paths: [""], methods: ["GET"] });
  });

  it("reads a positional string value", () => {
    assert.deepEqual(mappingFrom('@GetMapping("/users")'), {
      paths: ["/users"],
      methods: ["GET"],
    });
  });

  it("reads value and path named attributes", () => {
    assert.deepEqual(mappingFrom('@PostMapping(value = "/create")'), {
      paths: ["/create"],
      methods: ["POST"],
    });
    assert.deepEqual(mappingFrom('@PutMapping(path = "/update")'), {
      paths: ["/update"],
      methods: ["PUT"],
    });
  });

  it("reads array values, including multiline annotations", () => {
    assert.deepEqual(mappingFrom('@GetMapping({"/list", "/all"})'), {
      paths: ["/list", "/all"],
      methods: ["GET"],
    });
    assert.deepEqual(
      mappingFrom(`@RequestMapping(
        value = {
          "/foo",
          "/bar"
        },
        method = RequestMethod.GET
      )`),
      { paths: ["/foo", "/bar"], methods: ["GET"] },
    );
  });

  it("ignores produces, consumes, params, and other non-path attributes", () => {
    assert.deepEqual(
      mappingFrom('@GetMapping(value = "/x", produces = "application/json", consumes = MediaType.ALL_VALUE)'),
      { paths: ["/x"], methods: ["GET"] },
    );
  });

  it("keeps constant identifiers as placeholders", () => {
    assert.deepEqual(mappingFrom("@GetMapping(ApiPaths.USERS)"), {
      paths: ["${ApiPaths.USERS}"],
      methods: ["GET"],
    });
  });
});

describe("RequestMapping method attributes", () => {
  it("reads a single RequestMethod enum value", () => {
    assert.deepEqual(mappingFrom("@RequestMapping(value = \"/a\", method = RequestMethod.POST)"), {
      paths: ["/a"],
      methods: ["POST"],
    });
  });

  it("reads a method array and HttpMethod / string aliases", () => {
    assert.deepEqual(
      mappingFrom("@RequestMapping(path = \"/a\", method = { RequestMethod.GET, RequestMethod.POST })"),
      { paths: ["/a"], methods: ["GET", "POST"] },
    );
    assert.deepEqual(mappingFrom("@RequestMapping(value = \"/a\", method = HttpMethod.DELETE)"), {
      paths: ["/a"],
      methods: ["DELETE"],
    });
    assert.deepEqual(mappingFrom('@RequestMapping(value = "/a", method = "PATCH")'), {
      paths: ["/a"],
      methods: ["PATCH"],
    });
  });

  it("leaves methods empty when @RequestMapping does not specify method", () => {
    assert.deepEqual(mappingFrom('@RequestMapping("/a")'), { paths: ["/a"], methods: [] });
  });

  it("maps shortcut annotations to the corresponding HTTP method", () => {
    assert.equal(mappingFrom("@PatchMapping").methods[0], "PATCH");
    assert.equal(mappingFrom("@DeleteMapping(\"/x\")").methods[0], "DELETE");
  });

  it("parses fully qualified annotation names", () => {
    const attrs = mappingFrom(
      '@org.springframework.web.bind.annotation.GetMapping("/x")',
    );
    assert.deepEqual(attrs, { paths: ["/x"], methods: ["GET"] });
  });
});
