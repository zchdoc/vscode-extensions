import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  disambiguateModuleNames,
  isExcludedPath,
  parseGradleProjectName,
  parseMavenArtifactId,
  pickModuleForFile,
} from "../src/moduleUtils";

describe("parseMavenArtifactId", () => {
  it("skips the parent artifactId and uses the project artifactId", () => {
    const pom = `
      <project>
        <parent>
          <groupId>com.example</groupId>
          <artifactId>demo-parent</artifactId>
          <version>1.0.0</version>
        </parent>
        <!-- <artifactId>commented</artifactId> -->
        <artifactId>ic_card</artifactId>
      </project>
    `;
    assert.equal(parseMavenArtifactId(pom), "ic_card");
  });
});

describe("parseGradleProjectName", () => {
  it("reads rootProject.name and name assignments", () => {
    assert.equal(parseGradleProjectName(`rootProject.name = "ic_card"`), "ic_card");
    assert.equal(parseGradleProjectName(`rootProject.name='wallet'`), "wallet");
    assert.equal(
      parseGradleProjectName(`
        plugins { id 'java' }
        name = 'payment'
      `),
      "payment",
    );
  });
});

describe("pickModuleForFile", () => {
  it("picks the longest matching module root", () => {
    const modules = [
      { name: "root", rootPath: "E:/code/repo" },
      { name: "ic_card", rootPath: "E:/code/repo/ic_card" },
    ];
    const picked = pickModuleForFile("E:/code/repo/ic_card/src/main/java/Api.java", modules);
    assert.equal(picked?.name, "ic_card");
    const fromWindowsSeparators = pickModuleForFile(
      "E:\\code\\repo\\ic_card\\src\\main\\java\\Api.java",
      [
        { name: "root", rootPath: "E:\\code\\repo" },
        { name: "ic_card", rootPath: "E:\\code\\repo\\ic_card" },
      ],
    );
    assert.equal(fromWindowsSeparators?.name, "ic_card");
  });

  it("returns undefined when the file is outside every module", () => {
    assert.equal(
      pickModuleForFile("/tmp/other/Foo.java", [{ name: "app", rootPath: "/tmp/project" }]),
      undefined,
    );
  });
});

describe("isExcludedPath", () => {
  it("excludes Maven and Gradle build outputs but keeps source files", () => {
    assert.equal(isExcludedPath("/repo/ic_card/target/classes/Foo.java"), true);
    assert.equal(isExcludedPath("/repo/ic_card/build/generated/Foo.java"), true);
    assert.equal(isExcludedPath("/repo/ic_card/src/main/java/com/example/Foo.java"), false);
  });
});

describe("disambiguateModuleNames", () => {
  it("prefixes parent directory names when module names collide", () => {
    const modules = [
      { name: "app", rootPath: "/work/one/app" },
      { name: "app", rootPath: "/work/two/app" },
    ];
    disambiguateModuleNames(modules);
    assert.deepEqual(modules.map((module) => module.name).sort(), ["one/app", "two/app"]);
  });
});
