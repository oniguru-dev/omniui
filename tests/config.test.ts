import { describe, expect, test } from "bun:test";
import { getConfig } from "../src/libs/config.ts";
import { pkgRoot, projectRoot } from "../src/libs/paths.ts";

describe("config & paths", () => {
  test("resolves package and project roots", () => {
    expect(pkgRoot()).toBeTruthy();
    expect(projectRoot()).toBeTruthy();
  });

  test("loads project config", () => {
    const config = getConfig(projectRoot());
    expect(typeof config).toBe("object");
    expect(config).not.toBeNull();
  });
});
